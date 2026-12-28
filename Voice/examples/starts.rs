//! Prints the word starts of a recording: starts <model.onnx> <tokens.txt> <24 kHz s16 wav> <text>
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let read = |i: usize| std::fs::read(&a[i]).unwrap();
    let t = std::time::Instant::now();
    let aligner = sketchling_voice::align::Aligner::new(read(1), &String::from_utf8(read(2)).unwrap()).unwrap();
    eprintln!("load {:?}", t.elapsed());
    let sound: Vec<f32> = read(3)[44..].chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0).collect();
    let t = std::time::Instant::now();
    let starts = aligner.starts(&sound, &a[4]);
    eprintln!("align {:?}", t.elapsed());
    println!("{starts:?}");
}
