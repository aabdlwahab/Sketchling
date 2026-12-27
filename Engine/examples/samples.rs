//! Prints the sample input of every simulation, for the tests and the pictures.
fn main() {
    println!("{}", serde_json::to_string(&sketchling_engine::worked::samples()).unwrap());
}
