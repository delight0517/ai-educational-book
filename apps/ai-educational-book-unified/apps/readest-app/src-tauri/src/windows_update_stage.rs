use sha2::{Digest, Sha256};
use std::{
    fs::{File, OpenOptions},
    io::{self, Write},
    path::Path,
};

pub struct WindowsUpdateStage {
    file: File,
    digest: Sha256,
}

impl WindowsUpdateStage {
    pub fn new(path: &Path) -> io::Result<Self> {
        let file = OpenOptions::new().write(true).create_new(true).open(path)?;
        Ok(Self { file, digest: Sha256::new() })
    }

    pub fn write(&mut self, bytes: &[u8]) -> io::Result<()> {
        self.file.write_all(bytes)?;
        self.digest.update(bytes);
        Ok(())
    }

    pub fn finish(self) -> io::Result<String> {
        // Windows will not map an executable image while an open handle has
        // write access to it, even when that handle allows sharing.
        let Self { file, digest } = self;
        file.sync_all()?;
        drop(file);
        Ok(format!("{:x}", digest.finalize()))
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::{fs, process::{Command, Stdio}, time::{SystemTime, UNIX_EPOCH}};

    #[test]
    fn staged_executable_can_launch_after_checksum_finalization() {
        let system = std::env::var_os("SystemRoot").expect("SystemRoot");
        let source = Path::new(&system).join("System32").join("where.exe");
        let bytes = fs::read(source).expect("read Windows test executable");
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let stage = std::env::temp_dir().join(format!("AiebStagedExeTest-{}-{nonce}.exe", std::process::id()));
        let mut writer = WindowsUpdateStage::new(&stage).unwrap();
        for chunk in bytes.chunks(13_000) {
            writer.write(chunk).unwrap();
        }
        assert_eq!(writer.finish().unwrap(), format!("{:x}", Sha256::digest(&bytes)));
        let launched = Command::new(&stage)
            .arg("/?")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        fs::remove_file(&stage).unwrap();
        assert!(launched.is_ok(), "Windows blocked staged executable: {launched:?}");
    }
}
