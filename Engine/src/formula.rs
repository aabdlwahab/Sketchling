//! Formulas a model writes as text, such as `deposit * (1 + rate / 100)^years`.
//! They become a small checked tree. Nothing else can run.
use anyhow::{Result, bail, ensure};
use serde_json::{Value, json};
use std::collections::BTreeMap;

#[derive(Clone, Debug, PartialEq)]
pub enum Expr {
    Number(f64),
    Name(String),
    Call(&'static str, Vec<Expr>),
}

const FUNCTIONS: [(&str, usize); 14] = [
    ("sqrt", 1),
    ("abs", 1),
    ("exp", 1),
    ("ln", 1),
    ("log10", 1),
    ("sin", 1),
    ("cos", 1),
    ("tan", 1),
    ("floor", 1),
    ("ceil", 1),
    ("round", 1),
    ("min", 2),
    ("max", 2),
    ("mod", 2),
];

struct Parser {
    text: Vec<char>,
    at: usize,
    depth: usize,
}

pub fn parse(text: &str) -> Result<Expr> {
    // "area = side^2" is a natural way to write a formula; strip a leading "name =".
    let text = match text.split_once('=') {
        Some((lhs, rhs))
            if {
                let lhs = lhs.trim();
                !lhs.is_empty()
                    && lhs.starts_with(|c: char| c.is_ascii_alphabetic())
                    && lhs.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
            } =>
        {
            rhs
        }
        _ => text,
    };
    ensure!(text.chars().count() <= 200, "the formula is too long");
    let mut parser = Parser {
        text: text.replace("**", "^").chars().collect(),
        at: 0,
        depth: 0,
    };
    let tree = parser.sum()?;
    parser.space();
    ensure!(
        parser.at == parser.text.len(),
        "unexpected \"{}\"",
        parser.text[parser.at..].iter().collect::<String>()
    );
    Ok(tree)
}

fn call(name: &'static str, parts: Vec<Expr>) -> Expr {
    Expr::Call(name, parts)
}

impl Parser {
    fn space(&mut self) {
        while self.text.get(self.at).is_some_and(|c| c.is_whitespace()) {
            self.at += 1;
        }
    }
    fn take(&mut self, options: &[char]) -> Option<char> {
        self.space();
        let next = *self.text.get(self.at)?;
        options.contains(&next).then(|| {
            self.at += 1;
            next
        })
    }
    fn sum(&mut self) -> Result<Expr> {
        self.depth += 1;
        ensure!(self.depth <= 24, "the formula is nested too deeply");
        let mut left = self.product()?;
        while let Some(sign) = self.take(&['+', '-', '−', '–']) {
            let right = self.product()?;
            left = call(if sign == '+' { "add" } else { "sub" }, vec![left, right]);
        }
        self.depth -= 1;
        Ok(left)
    }
    fn product(&mut self) -> Result<Expr> {
        let mut left = self.signed()?;
        loop {
            let name = match self.take(&['*', '×', '·', '/', '÷']) {
                Some('/' | '÷') => "div",
                Some(_) => "mul",
                None if self.remainder() => "mod",
                None => return Ok(left),
            };
            let right = self.signed()?;
            left = call(name, vec![left, right]);
        }
    }
    /// 15 % 7 and 15 mod 7. A % that nothing follows, as in 22%, is a percentage.
    fn remainder(&mut self) -> bool {
        self.space();
        let rest: String = self.text[self.at..].iter().collect();
        let Some((sign, value)) = ["%", "mod "].iter().find_map(|s| Some((s, rest.strip_prefix(s)?))) else { return false };
        let follows = value.trim_start().starts_with(|c: char| c.is_ascii_alphanumeric() || matches!(c, '(' | '.'));
        if follows {
            self.at += sign.len();
        }
        follows
    }
    fn percent(&mut self) -> bool {
        let at = self.at;
        let remainder = self.remainder();
        self.at = at;
        !remainder && self.take(&['%']).is_some()
    }
    fn signed(&mut self) -> Result<Expr> {
        if self.take(&['-', '−', '–']).is_some() {
            self.depth += 1;
            ensure!(self.depth <= 24, "the formula is nested too deeply");
            let inner = self.signed()?;
            self.depth -= 1;
            return Ok(call("neg", vec![inner]));
        }
        self.power()
    }
    fn power(&mut self) -> Result<Expr> {
        let base = self.atom()?;
        if let Some(small) = self.take(&['²', '³']) {
            let n = if small == '²' { 2. } else { 3. };
            return Ok(call("pow", vec![base, Expr::Number(n)]));
        }
        if self.take(&['^']).is_some() {
            let exponent = self.signed()?;
            return Ok(call("pow", vec![base, exponent]));
        }
        Ok(base)
    }
    fn atom(&mut self) -> Result<Expr> {
        self.space();
        let Some(&first) = self.text.get(self.at) else {
            bail!("the formula ends too early");
        };
        if first == '(' {
            self.at += 1;
            let inner = self.sum()?;
            ensure!(self.take(&[')']).is_some(), "a bracket is not closed");
            return Ok(inner);
        }
        let from = self.at;
        if first.is_ascii_digit() || first == '.' {
            while self
                .text
                .get(self.at)
                .is_some_and(|c| c.is_ascii_digit() || *c == '.')
            {
                self.at += 1;
            }
            let digits: String = self.text[from..self.at].iter().collect();
            return match digits.parse::<f64>() {
                Ok(n) if n.is_finite() && self.percent() => {
                    Ok(call("div", vec![Expr::Number(n), Expr::Number(100.)]))
                }
                Ok(n) if n.is_finite() => Ok(Expr::Number(n)),
                _ => bail!("\"{digits}\" is not a number"),
            };
        }
        if first.is_ascii_alphabetic() {
            while self
                .text
                .get(self.at)
                .is_some_and(|c| c.is_ascii_alphanumeric() || *c == '_')
            {
                self.at += 1;
            }
            let name: String = self.text[from..self.at].iter().collect();
            if self.take(&['(']).is_none() {
                return Ok(if name == "pi" {
                    Expr::Number(std::f64::consts::PI)
                } else {
                    Expr::Name(name)
                });
            }
            let known = match name.to_lowercase().as_str() {
                "log" => "log10".to_owned(),
                "ceiling" | "roundup" | "round_up" => "ceil".to_owned(),
                "rounddown" | "round_down" => "floor".to_owned(),
                other => other.to_owned(),
            };
            let Some(&(function, count)) = FUNCTIONS.iter().find(|f| f.0 == known) else {
                bail!("there is no function named \"{name}\"");
            };
            let mut parts = vec![self.sum()?];
            while self.take(&[',']).is_some() {
                parts.push(self.sum()?);
            }
            ensure!(
                self.take(&[')']).is_some(),
                "a bracket is not closed after {name}"
            );
            // round(x, 2) keeps two decimals, and min or max may compare more than two.
            if let ("round", [_, Expr::Number(places)]) = (function, parts.as_slice()) {
                ensure!((0. ..=6.).contains(places) && places.fract() == 0., "round keeps 0 to 6 decimals");
                let scale = Expr::Number(10f64.powf(*places));
                let whole = call("mul", vec![parts.swap_remove(0), scale.clone()]);
                return Ok(call("div", vec![call("round", vec![whole]), scale]));
            }
            if count == 2 && (3..=6).contains(&parts.len()) {
                let mut rest = parts.into_iter();
                let first = rest.next().unwrap();
                return Ok(rest.fold(first, |a, b| call(function, vec![a, b])));
            }
            ensure!(parts.len() == count, "{name} needs {count} value(s)");
            return Ok(call(function, parts));
        }
        bail!("unexpected \"{first}\"")
    }
}

impl Expr {
    pub fn names<'a>(&'a self, out: &mut Vec<&'a str>) {
        match self {
            Expr::Name(name) if !out.contains(&name.as_str()) => out.push(name),
            Expr::Call(_, parts) => parts.iter().for_each(|p| p.names(out)),
            _ => {}
        }
    }
    /// Numbers written in the formula itself, such as the 12 in pay / 12.
    pub fn literals(&self, out: &mut Vec<f64>) {
        match self {
            Expr::Number(n) => out.push(*n),
            Expr::Call(_, parts) => parts.iter().for_each(|p| p.literals(out)),
            _ => {}
        }
    }
    /// Every step on the way to the result, such as the 41 in 900 / (40 + 1).
    pub fn steps(&self, values: &BTreeMap<String, f64>, out: &mut Vec<f64>) {
        if let Expr::Call(_, parts) = self {
            out.push(self.value(values));
            parts.iter().for_each(|p| p.steps(values, out));
        }
    }
    pub fn value(&self, values: &BTreeMap<String, f64>) -> f64 {
        match self {
            Expr::Number(n) => *n,
            Expr::Name(name) => values.get(name).copied().unwrap_or(f64::NAN),
            Expr::Call(name, parts) => {
                let a = parts[0].value(values);
                let b = parts.get(1).map_or(f64::NAN, |p| p.value(values));
                match *name {
                    "add" => a + b,
                    "sub" => a - b,
                    "mul" => a * b,
                    "div" => a / b,
                    "pow" => a.powf(b),
                    "neg" => -a,
                    "sqrt" => a.sqrt(),
                    "abs" => a.abs(),
                    "exp" => a.exp(),
                    "ln" => a.ln(),
                    "log10" => a.log10(),
                    "sin" => a.sin(),
                    "cos" => a.cos(),
                    "tan" => a.tan(),
                    "floor" => a.floor(),
                    "ceil" => a.ceil(),
                    "round" => (a + 0.5).floor(),
                    "min" => a.min(b),
                    "max" => a.max(b),
                    "mod" => a - b * (a / b).floor(),
                    _ => f64::NAN,
                }
            }
        }
    }
    pub fn json(&self) -> Value {
        match self {
            Expr::Number(n) => json!(n),
            Expr::Name(name) => json!(name),
            Expr::Call(name, parts) => {
                let mut list = vec![json!(name)];
                list.extend(parts.iter().map(Expr::json));
                Value::Array(list)
            }
        }
    }
    /// The tree again from what `json` wrote.
    pub fn read(value: &Value) -> Option<Expr> {
        Some(match value {
            Value::Number(n) => Expr::Number(n.as_f64()?),
            Value::String(name) => Expr::Name(name.clone()),
            Value::Array(list) => {
                let name = list.first()?.as_str()?;
                let name = FUNCTIONS.iter().map(|f| f.0).chain(["add", "sub", "mul", "div", "pow", "neg"]).find(|f| *f == name)?;
                Expr::Call(name, list[1..].iter().map(Expr::read).collect::<Option<_>>()?)
            }
            _ => return None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn at(text: &str) -> f64 {
        let values = [("a", 1000.), ("r", 20.), ("n", 3.)];
        let values = values.map(|(k, v)| (k.to_owned(), v)).into();
        parse(text).unwrap().value(&values)
    }
    #[test]
    fn rounds_the_ways_people_write_it() {
        assert_eq!((at("ceil(0.96 / 0.5) * 0.5"), at("ceiling(n)"), at("floor(2.9)")), (1., 3., 2.));
        assert_eq!((at("round(a / n, 2)"), at("round(a / n)")), (333.33, 333.));
        assert_eq!((at("log(a)"), at("max(1, n, 2)"), at("min(r, n, 5, 4)")), (3., 3., 3.));
        assert!((at("a * 22%") - 220.).abs() < 1e-9);
        assert!(parse("round(a, n)").is_err() && parse("ceil(a, 2)").is_err() && parse("floor()").is_err());
    }
    #[test]
    fn follows_the_usual_order() {
        assert!((at("a * (1 + r/100)^n") - 1728.).abs() < 1e-9);
        assert_eq!(at("total = 2 + 3 × 4 − 1"), 13.);
        assert_eq!(at("-n^2"), -9.);
        assert_eq!(at("2^-1"), 0.5);
        assert_eq!(at("2^3^2"), 512.);
        assert_eq!(at("n²"), 9.);
        assert_eq!(at("max(n, sqrt(16)) ** 2"), 16.);
        assert_eq!(at("12 / 4 / 3"), 1.);
    }
    #[test]
    fn a_remainder_is_not_a_percentage() {
        assert_eq!((at("15 % 7"), at("15 mod 7"), at("mod(22, 7)"), at("r % n + 1"), at("(a + 2) % 7 * 2")), (1., 1., 1., 3., 2.));
        assert_eq!((at("50%"), at("50% * r"), at("r * 50% + 1")), (0.5, 10., 11.));
    }
    #[test]
    fn refuses_anything_else() {
        for bad in ["", "a +", "(a", "a b", "eval(a)", "min(a)", "a;b", "1.2.3", "r%"] {
            assert!(parse(bad).is_err(), "{bad}");
        }
        assert!(parse(&"(".repeat(150)).is_err());
        assert!(parse(&"-".repeat(150)).is_err());
    }
}
