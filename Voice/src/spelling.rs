//! How a written word sounds, in plain letters, to find it in the speech.
use ptts::preprocess::{Lang, Rules, normalize_text};
use unicode_normalization::UnicodeNormalization;

const SMALL: [&str; 20] = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS: [&str; 10] = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

pub fn number(n: u64) -> String {
    let rest = |r: u64, joint: &str| if r == 0 { String::new() } else { format!("{joint}{}", number(r)) };
    match n {
        0..20 => SMALL[n as usize].into(),
        20..100 => TENS[n as usize / 10].to_string() + &rest(n % 10, " "),
        100..1000 => format!("{} hundred{}", number(n / 100), rest(n % 100, " and ")),
        _ => {
            let (size, name) = [(1_000_000_000_000, "trillion"), (1_000_000_000, "billion"), (1_000_000, "million"), (1000, "thousand")].into_iter().find(|(s, _)| n >= *s).unwrap();
            format!("{} {name}{}", number(n / size), rest(n % size, if n % size < 100 { " and " } else { " " }))
        }
    }
}
fn year(n: u64) -> String {
    let (a, b) = (n / 100, n % 100);
    match b {
        0 if a % 10 == 0 => number(n),
        0 => format!("{} hundred", number(a)),
        1..10 if a % 10 == 0 => number(n),
        1..10 => format!("{} oh {}", number(a), number(b)),
        _ => format!("{} {}", number(a), number(b)),
    }
}
fn ordinal(n: u64) -> String {
    let words = number(n);
    let (start, last) = words.rsplit_once(' ').map_or(("", words.as_str()), |(a, b)| (a, b));
    let last = match last {
        "one" => "first".into(),
        "two" => "second".into(),
        "three" => "third".into(),
        "five" => "fifth".into(),
        "eight" => "eighth".into(),
        "nine" => "ninth".into(),
        "twelve" => "twelfth".into(),
        w if w.ends_with('y') => format!("{}ieth", &w[..w.len() - 1]),
        w => format!("{w}th"),
    };
    format!("{start} {last}").trim().into()
}

/// The spoken words of one written word: "30%" is thirty and percent.
pub fn spoken(word: &str) -> Vec<String> {
    let text = normalize_text(word, Lang::En, Rules::DEFAULT).to_lowercase().replace('%', " percent ").replace('&', " and ").replace('’', "'");
    let text: Vec<char> = text.nfkd().filter(char::is_ascii).collect();
    let mut out = String::new();
    let mut i = 0;
    while i < text.len() {
        if !text[i].is_ascii_digit() {
            out.push(if text[i].is_ascii_lowercase() || text[i] == '\'' { text[i] } else { ' ' });
            i += 1;
            continue;
        }
        let from = i;
        while i < text.len() && text[i].is_ascii_digit() {
            i += 1;
        }
        let digits: String = text[from..i].iter().collect();
        let after: String = text[i..].iter().take(2).collect();
        let said = match digits.parse::<u64>() {
            Ok(n) if digits.len() <= 12 => {
                if ["st", "nd", "rd", "th"].contains(&after.as_str()) {
                    i += 2;
                    ordinal(n)
                } else if (1100..2100).contains(&n) {
                    year(n)
                } else {
                    number(n)
                }
            }
            // A long number is read digit by digit.
            _ => digits.bytes().map(|d| SMALL[(d - b'0') as usize]).collect::<Vec<_>>().join(" "),
        };
        out += &format!(" {said} ");
    }
    out.split(' ').map(|w| w.trim_matches('\'').to_string()).filter(|w| !w.is_empty()).collect()
}

/// Passages of whole sentences, short enough to speak and to time in one go.
pub fn passages(text: &str) -> Vec<String> {
    const MOST: usize = 500;
    let (mut done, mut block, mut length) = (vec![], String::new(), 0);
    let mut sentence: Vec<&str> = vec![];
    let mut add = |sentence: &mut Vec<&str>| {
        let size = sentence.iter().map(|w| w.chars().count() + 1).sum::<usize>();
        if length > 0 && length + size > MOST {
            done.push(std::mem::take(&mut block));
            length = 0;
        }
        for word in sentence.drain(..) {
            let size = word.chars().count() + 1;
            if length > 0 && length + size > MOST {
                done.push(std::mem::take(&mut block));
                length = 0;
            }
            if !block.is_empty() {
                block.push(' ');
            }
            block += word;
            length += size;
        }
    };
    for line in text.lines() {
        for word in line.split_whitespace() {
            sentence.push(word);
            if word.ends_with(['.', '?', '!']) {
                add(&mut sentence);
            }
        }
        add(&mut sentence);
    }
    if !block.is_empty() {
        done.push(block);
    }
    done
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn words() {
        for (word, said) in [("cookie,", "cookie"), ("30%", "thirty percent"), ("1,728", "one thousand seven hundred and twenty eight"), ("1998", "nineteen ninety eight"), ("2005", "two thousand and five"), ("21st", "twenty first"), ("don’t", "don't"), ("naïve", "naive"), ("—", ""), ("R&D", "r and d")] {
            assert_eq!(spoken(word).join(" "), said, "{word}");
        }
    }
    #[test]
    fn every_word_stays_in_its_place() {
        let text = "One two. Three\nfour ".repeat(200) + &"x".repeat(900);
        let blocks = passages(&text);
        assert_eq!(blocks.join(" "), text.split_whitespace().collect::<Vec<_>>().join(" "));
        assert!(blocks.len() > 5 && blocks.iter().rev().skip(1).all(|b| b.len() <= 500));
    }
}
