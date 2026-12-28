//! The second at which every word starts, from the speech and its text. The model
//! is ZipFA, which says how likely every letter is in every 20 ms.
use crate::spelling::spoken;
use rustfft::{Fft, FftPlanner, num_complex::Complex};
use rten::Model;
use rten_tensor::{NdTensor, prelude::*};
use std::{collections::HashMap, error::Error, f32::consts::PI, sync::Arc};

const RATE: usize = 16000;
const BINS: usize = 80;
// Four seconds at once, with one more before and after them.
const STEP: usize = 400;
const BEFORE: usize = 100;

pub struct Aligner {
    model: Model,
    letters: HashMap<String, usize>,
    mel: Vec<Vec<(usize, f32)>>,
    shape: Vec<f32>,
    fft: Arc<dyn Fft<f32>>,
}

/// From 24 to 16 thousand samples a second.
pub fn thinner(sound: &[f32]) -> Vec<f32> {
    const REACH: isize = 36;
    let cut = 7600.0 / 24000.0;
    let kernel = |t: f32| {
        let wave = if t.abs() < 1e-6 { 2.0 * cut } else { (2.0 * PI * cut * t).sin() / (PI * t) };
        wave * (0.5 + 0.5 * (PI * t / (REACH as f32 + 1.0)).cos())
    };
    let taps: [Vec<f32>; 2] = [0.0, 0.5].map(|half| (-REACH..=REACH).map(|k| kernel(k as f32 - half)).collect());
    (0..sound.len() * 2 / 3)
        .map(|n| {
            let (at, half) = ((n * 3 / 2) as isize, n % 2);
            taps[half].iter().zip(-REACH..=REACH).map(|(w, k)| sound.get((at + k) as usize).map_or(0.0, |s| s * w)).sum()
        })
        .collect()
}

impl Aligner {
    pub fn new(model: Vec<u8>, letters: &str) -> Result<Self, Box<dyn Error>> {
        let model = Model::load(model)?;
        let letters = letters.lines().filter_map(|l| l.split_once(' ')).filter_map(|(k, v)| Some((k.to_string(), v.trim().parse().ok()?))).collect();
        let pitch = |hertz: f32| 1127.0 * (1.0 + hertz / 700.0).ln();
        let (low, high) = (pitch(20.0), pitch(7600.0));
        let step = (high - low) / (BINS + 1) as f32;
        let mel = (0..BINS)
            .map(|b| {
                let left = low + b as f32 * step;
                (0..256)
                    .filter_map(|i| {
                        let at = (pitch(i as f32 * RATE as f32 / 512.0) - left) / step;
                        (at > 0.0 && at < 2.0).then_some((i, if at <= 1.0 { at } else { 2.0 - at }))
                    })
                    .collect()
            })
            .collect();
        let shape = (0..400).map(|i| (0.5 - 0.5 * (2.0 * PI * i as f32 / 399.0).cos()).powf(0.85)).collect();
        Ok(Self { model, letters, mel, shape, fft: FftPlanner::new().plan_fft_forward(512) })
    }
    /// What an ear hears in every 10 ms, the way Kaldi counts it.
    fn heard(&self, sound: &[f32]) -> Vec<[f32; BINS]> {
        let length = sound.len() as isize;
        let sample = |mut i: isize| {
            while i < 0 || i >= length {
                i = if i < 0 { -i - 1 } else { 2 * length - 1 - i };
            }
            sound[i as usize]
        };
        (0..(sound.len() + 80) / 160)
            .map(|f| {
                let from = f as isize * 160 - 120;
                let mut w: Vec<f32> = (0..400).map(|i| sample(from + i)).collect();
                let mean = w.iter().sum::<f32>() / 400.0;
                w.iter_mut().for_each(|v| *v -= mean);
                for i in (1..400).rev() {
                    w[i] -= 0.97 * w[i - 1];
                }
                w[0] -= 0.97 * w[0];
                let mut wave: Vec<Complex<f32>> = (0..512).map(|i| Complex::new(if i < 400 { w[i] * self.shape[i] } else { 0.0 }, 0.0)).collect();
                self.fft.process(&mut wave);
                std::array::from_fn(|b| self.mel[b].iter().map(|&(i, share)| wave[i].norm_sqr() * share).sum::<f32>().max(f32::EPSILON).ln())
            })
            .collect()
    }
    fn scores(&self, sound: &[f32]) -> Result<Vec<Vec<f32>>, Box<dyn Error>> {
        let heard = self.heard(sound);
        let mut all = vec![];
        for at in (0..heard.len()).step_by(STEP) {
            let from = at.saturating_sub(BEFORE);
            let part = &heard[from..heard.len().min(at + STEP + BEFORE)];
            let x = NdTensor::from_data([1, part.len(), BINS], part.as_flattened().to_vec());
            let length = NdTensor::from_data([1], vec![part.len() as i32]);
            let id = |name| self.model.node_id(name);
            let [odds] = self.model.run_n(vec![(id("x")?, x.into()), (id("x_lens")?, length.into())], [id("log_probs")?], None)?;
            let odds: NdTensor<f32, 3> = odds.try_into()?;
            let first = (at - from) / 2;
            for f in first..odds.size(1).min(first + STEP / 2) {
                all.push(odds.slice((0, f)).iter().copied().collect());
            }
        }
        Ok(all)
    }
    /// One start for every written word. Without a clear answer the words share
    /// the time by their length, because speech without exact timing is still speech.
    pub fn starts(&self, sound: &[f32], text: &str) -> Vec<f32> {
        let end = sound.len() as f32 / 24000.0;
        let words: Vec<&str> = text.split_whitespace().collect();
        self.heard_starts(sound, &words, end).unwrap_or_else(|| {
            let whole = words.iter().map(|w| w.chars().count() + 1).sum::<usize>().max(1) as f32;
            let mut before = 0;
            words.iter().map(|w| { let at = before as f32 / whole * end; before += w.chars().count() + 1; at }).collect()
        })
    }
    fn heard_starts(&self, sound: &[f32], words: &[&str], end: f32) -> Option<Vec<f32>> {
        let gap = *self.letters.get("▁")?;
        let (mut ids, mut owners) = (vec![], vec![]);
        for (i, word) in words.iter().enumerate() {
            for part in spoken(word) {
                ids.push(gap);
                owners.push(None);
                for letter in part.chars() {
                    ids.push(*self.letters.get(letter.to_string().as_str())?);
                    owners.push(Some(i));
                }
            }
        }
        if ids.is_empty() || sound.len() < 2400 {
            return None;
        }
        let path = best_path(&self.scores(&thinner(sound)).ok()?, &ids)?;
        let mut starts = vec![None; words.len()];
        for (frame, state) in path.into_iter().enumerate() {
            if state % 2 == 1 && let Some(i) = owners[state / 2] {
                starts[i].get_or_insert(frame as f32 * 0.02);
            }
        }
        // A lone dash starts with the word after it.
        let mut next = end;
        for start in starts.iter_mut().rev() {
            next = *start.get_or_insert(next);
        }
        starts.into_iter().collect()
    }
}

/// The likeliest way through known text. Even states are pauses, state 2i+1 is letter i.
fn best_path(scores: &[Vec<f32>], ids: &[usize]) -> Option<Vec<usize>> {
    let states = 2 * ids.len() + 1;
    let label = |s: usize| if s % 2 == 1 { ids[s / 2] } else { 0 };
    let mut odds = vec![f32::NEG_INFINITY; states];
    odds[0] = 0.0;
    let mut steps = vec![0u8; scores.len() * states];
    for (t, frame) in scores.iter().enumerate() {
        for s in (0..states).rev() {
            let (mut best, mut step) = (odds[s], 0);
            if s > 0 && odds[s - 1] > best {
                (best, step) = (odds[s - 1], 1);
            }
            // From one letter straight to the next, unless they are the same.
            if s > 2 && s % 2 == 1 && label(s) != label(s - 2) && odds[s - 2] > best {
                (best, step) = (odds[s - 2], 2);
            }
            odds[s] = best + frame[label(s)];
            steps[t * states + s] = step;
        }
    }
    let mut state = if odds[states - 1] > odds[states - 2] { states - 1 } else { states - 2 };
    if !odds[state].is_finite() {
        return None;
    }
    let mut path = vec![0; scores.len()];
    for t in (0..scores.len()).rev() {
        path[t] = state;
        state -= steps[t * states + state] as usize;
    }
    Some(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn follows_the_letters() {
        let sure = |id: usize| (0..4).map(|i| if i == id { -0.1 } else { -5.0 }).collect::<Vec<f32>>();
        let scores: Vec<_> = [0, 1, 1, 0, 2, 0, 2, 3].map(sure).into();
        assert_eq!(best_path(&scores, &[1, 2, 2, 3]), Some(vec![0, 1, 1, 2, 3, 4, 5, 7]));
        assert_eq!(best_path(&scores[..3], &[1, 2, 2, 3]), None);
    }
    #[test]
    fn keeps_a_tone() {
        let tone = |rate: f32, n: usize| (0..n).map(|i| (2.0 * PI * 1000.0 * i as f32 / rate).sin()).collect::<Vec<_>>();
        let (made, right) = (thinner(&tone(24000.0, 2400)), tone(16000.0, 1600));
        assert_eq!(made.len(), 1600);
        assert!(made[50..1550].iter().zip(&right[50..1550]).all(|(a, b)| (a - b).abs() < 0.01));
    }
}
