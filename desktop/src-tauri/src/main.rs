#![windows_subsystem = "windows"]
mod cloud;
mod companion;
mod connectors;
mod daycore;
mod home;
mod music;
mod runtime;
mod scratch;
mod speech;
mod today;
mod vault;
fn main() {
    runtime::run();
}
