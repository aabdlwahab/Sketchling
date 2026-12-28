//! Tilly, the voice that comes with Sketchling. Text goes in, and speech comes
//! out with the second at which every word starts. It runs on this computer.
pub mod align;
pub mod speech;
pub mod spelling;
#[cfg(target_arch = "wasm32")]
mod wasm;

pub struct Narrator {
    speaker: speech::Speaker,
    aligner: align::Aligner,
}
type Failure = Box<dyn std::error::Error>;

impl Narrator {
    /// The settings, tokenizer, weights and voice of Phonon, then the model and letters of ZipFA.
    pub fn new(files: Vec<Vec<u8>>) -> Result<Self, Failure> {
        let [config, tokenizer, weights, voice, model, letters]: [Vec<u8>; 6] = files.try_into().map_err(|_| "The voice needs six files.")?;
        Ok(Self {
            speaker: speech::Speaker::new(&config, &tokenizer, weights, &voice)?,
            aligner: align::Aligner::new(model, std::str::from_utf8(&letters)?)?,
        })
    }
    pub fn narrate(&self, text: &str) -> Result<(Vec<f32>, Vec<f32>), Failure> {
        let (mut sound, mut starts) = (vec![], vec![]);
        for passage in spelling::passages(text) {
            let said = self.speaker.say(&passage)?;
            let before = sound.len() as f32 / speech::RATE as f32;
            starts.extend(self.aligner.starts(&said, &passage).into_iter().map(|s| s + before));
            sound.extend(said);
        }
        Ok((sound, starts))
    }
}
