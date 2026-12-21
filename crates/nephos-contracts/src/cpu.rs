//! Exact conversion between displayed vCPUs and workload CPU allocations.

use std::fmt;
use std::num::NonZeroU32;
use std::str::FromStr;

const PER_VCPU: u32 = 1000;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Cpu(NonZeroU32);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CpuError {
    InvalidDecimal,
    OutOfRange,
    FractionalOrb,
}

impl Cpu {
    pub fn from_millivcpu(value: u32) -> Result<Self, CpuError> {
        NonZeroU32::new(value).map(Self).ok_or(CpuError::OutOfRange)
    }

    pub fn millivcpu(self) -> u32 {
        self.0.get()
    }

    /// Validate both custom and resolved catalog allocations before booting an Orb.
    pub fn orb_vcpus(self) -> Result<u32, CpuError> {
        if !self.millivcpu().is_multiple_of(PER_VCPU) {
            return Err(CpuError::FractionalOrb);
        }
        Ok(self.millivcpu() / PER_VCPU)
    }
}

impl FromStr for Cpu {
    type Err = CpuError;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        let (whole, fraction) = text.split_once('.').unwrap_or((text, "0"));
        if whole.is_empty()
            || !(1..=3).contains(&fraction.len())
            || !whole
                .bytes()
                .chain(fraction.bytes())
                .all(|b| b.is_ascii_digit())
        {
            return Err(CpuError::InvalidDecimal);
        }
        let digits = format!("{whole}{fraction:0<3}");
        Self::from_millivcpu(digits.parse().map_err(|_| CpuError::OutOfRange)?)
    }
}

impl fmt::Display for Cpu {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let amount = self.millivcpu();
        write!(f, "{}", amount / PER_VCPU)?;
        let fraction = amount % PER_VCPU;
        if fraction != 0 {
            write!(f, ".{}", format!("{fraction:03}").trim_end_matches('0'))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_decimal_round_trip() {
        for (input, amount, display) in [
            ("0.001", 1, "0.001"),
            ("0.125", 125, "0.125"),
            ("0.250", 250, "0.25"),
            ("1.5", 1500, "1.5"),
            ("2", 2000, "2"),
            ("4294967.295", u32::MAX, "4294967.295"),
        ] {
            let cpu = input.parse::<Cpu>().unwrap();
            assert_eq!(cpu.millivcpu(), amount);
            assert_eq!(cpu.to_string(), display);
            assert_eq!(display.parse(), Ok(cpu));
        }
    }

    #[test]
    fn refuse_lossy_or_invalid_values() {
        for input in [
            "0",
            "0.000",
            "1.0001",
            "-2",
            "1.",
            "1e2",
            "2.3.4",
            "4294967.296",
        ] {
            assert!(input.parse::<Cpu>().is_err(), "{input}");
        }
    }

    #[test]
    fn orb_requires_whole_vcpus() {
        assert_eq!(Cpu::from_millivcpu(2000).unwrap().orb_vcpus(), Ok(2));
        assert_eq!(
            Cpu::from_millivcpu(1500).unwrap().orb_vcpus(),
            Err(CpuError::FractionalOrb)
        );
    }
}
