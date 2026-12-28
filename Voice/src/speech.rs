//! Text to 24 kHz sound with Phonon 31M, one step at a time and without threads.
use ptts::flow_lm::{NormalRng, StepInput};
use ptts::plan::{self, EosPolicy, FadeIn};
use ptts::preprocess::{Lang, Normalize};
use ptts::tts_model::{TTSConfig, TTSModel, TTSState};
use ptts::{Result, loader};
use std::collections::HashMap;
use std::io::Cursor;
use xn::nn::VB;

type Q = xn::quantized::Q80F32;
pub const RATE: usize = 24000;

pub struct Speaker {
    model: TTSModel<Q>,
    frame_rate: f64,
    voice: TTSState<Q>,
    voice_len: usize,
}

impl Speaker {
    pub fn new(config: &[u8], tokenizer: &[u8], weights: Vec<u8>, voice: &[u8]) -> Result<Self> {
        let config: TTSConfig = serde_json::from_slice(config).map_err(xn::Error::wrap)?;
        let vb = VB::load_gguf_with_key_map(Cursor::new(weights), xn::CPU, loader::remap_key)?.root();
        let conditions = HashMap::from([("duration_delta".to_string(), "0".to_string())]);
        let model = TTSModel::<Q>::load(&vb, Box::new(ptts::tok::Tok::from_bytes(tokenizer)?), &config, &conditions)?;
        let summed = loader::load_conditions(&vb, &config, &conditions)?;
        let emb = loader::load_voice_emb_from_bytes(voice, config.embeddings_ext.as_deref(), model.speaker_proj(), &xn::CPU)?;
        let voice_len = model.voice_prompt_len(emb.dim(1usize)?);
        let mut state = model.init_flow_lm_state(1, voice_len)?;
        state.flow_lm_state.conditions = summed;
        model.prompt_audio(&mut state, &emb)?;
        Ok(Self { model, frame_rate: config.mimi.frame_rate, voice: state, voice_len })
    }
    /// The sound of a passage of a few sentences, from -1 to 1.
    pub fn say(&self, text: &str) -> Result<Vec<f32>> {
        let tokenizer = self.model.flow_lm.conditioner.tokenizer.as_ref().expect("loaded with one").as_ref();
        let chunks = plan::chunks(tokenizer, text, Normalize::for_lang(Lang::En), 50, self.frame_rate)?;
        let chunks = plan::fit_or_error(chunks, plan::MAX_FIT_TOKENS, tokenizer, self.frame_rate)?;
        let mut rng = NormalRng::new(0.3, 4242424242424242)?;
        let mut sound = vec![];
        for chunk in chunks {
            let room = self.voice_len + chunk.tokens.len() + chunk.frame_budget;
            let prefix = &self.voice.flow_lm_state;
            let mut state = TTSState {
                flow_lm_state: ptts::flow_lm::FlowLMState::new(prefix.transformer_state.with_seq_budget(room)?, prefix.conditions.clone()),
            };
            self.model.prompt_text_and_bos(&mut state, &chunk.tokens)?;
            let mut decoder = self.model.init_mimi_state(1)?;
            let (mut fade, mut eos) = (FadeIn::new(RATE), EosPolicy::new(chunk.frames_after_eos));
            let mut frames = vec![];
            for _ in 0..chunk.frame_budget {
                let input = frames.last().map_or(StepInput::Bos { batch: 1 }, StepInput::Latent);
                let (next, end) = self.model.generate_step(&mut state, input, &mut rng)?;
                frames.push(next);
                if eos.should_stop(end) {
                    break;
                }
            }
            // Many frames at once take far less time than one after the other.
            for some in frames.chunks(16) {
                let some = xn::Tensor::cat(&some.iter().collect::<Vec<_>>(), 1)?;
                let mut pcm = self.model.decode_latent(&some, &mut decoder)?.to_vec()?;
                fade.apply(&mut pcm);
                sound.append(&mut pcm);
            }
        }
        Ok(sound)
    }
}
