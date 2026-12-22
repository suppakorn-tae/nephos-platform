//! Nephos resource identity and initial display names.
use time::OffsetDateTime;
use uuid::Uuid;

#[derive(Clone, Copy, Debug)]
pub enum ResourceKind {
    Orb,
    Spark,
    Cube,
    Vpc,
    Subnet,
    SecurityGroup,
}

impl ResourceKind {
    fn prefix(self) -> &'static str {
        match self {
            Self::Orb => "orb",
            Self::Spark => "spark",
            Self::Cube => "cube",
            Self::Vpc => "vpc",
            Self::Subnet => "subnet",
            Self::SecurityGroup => "sg",
        }
    }
}

pub const DEFAULT_VPC: &str = "default";
pub const DEFAULT_SUBNET: &str = "default-a";
pub const DEFAULT_SECURITY_GROUP: &str = "default";

/// Allocate once on the leader after checking idempotency. Replicate both values.
#[derive(Clone, Debug)]
pub struct ResourceIdentity {
    pub id: Uuid,
    pub name: String,
}

impl ResourceIdentity {
    /// Pass validated input and all occupied names in scope, including VPC
    /// hostnames for workloads. Explicit duplicates remain conflicts at commit.
    pub fn new(
        kind: ResourceKind,
        requested: Option<String>,
        occupied: impl Fn(&str) -> bool,
    ) -> Self {
        Self::resolve(Uuid::now_v7(), kind, requested, occupied)
    }

    /// Use the leader's request timestamp for both the UUID and the name.
    pub fn at_millis(
        ms: i64,
        kind: ResourceKind,
        requested: Option<String>,
        occupied: impl Fn(&str) -> bool,
    ) -> Option<Self> {
        if !(0..1 << 48).contains(&ms) {
            return None;
        }
        let timestamp = uuid::Timestamp::from_unix_time(
            (ms / 1000) as u64,
            (ms % 1000) as u32 * 1_000_000,
            0,
            0,
        );
        Some(Self::resolve(
            Uuid::new_v7(timestamp),
            kind,
            requested,
            occupied,
        ))
    }

    fn resolve(
        id: Uuid,
        kind: ResourceKind,
        requested: Option<String>,
        occupied: impl Fn(&str) -> bool,
    ) -> Self {
        let mut identity = Self {
            id,
            name: String::new(),
        };
        match requested {
            Some(name) => identity.name = name,
            None => identity.resolve_generated(kind, occupied),
        }
        identity
    }

    /// Re-evaluate an uncommitted generated name after a version rejection.
    /// The original UUID fixes the minute even if the clock has advanced.
    pub fn resolve_generated(&mut self, kind: ResourceKind, occupied: impl Fn(&str) -> bool) {
        let (seconds, _) = self.id.get_timestamp().expect("UUIDv7 timestamp").to_unix();
        let utc = OffsetDateTime::from_unix_timestamp(seconds as i64).expect("UUIDv7 time");
        self.name = available_name(kind, utc, occupied);
    }
}

fn available_name(
    kind: ResourceKind,
    utc: OffsetDateTime,
    occupied: impl Fn(&str) -> bool,
) -> String {
    let base = format!(
        "{}-{:04}{:02}{:02}-{:02}{:02}",
        kind.prefix(),
        utc.year(),
        utc.month() as u8,
        utc.day(),
        utc.hour(),
        utc.minute()
    );
    name_candidates(&base)
        .find(|name| !occupied(name))
        .expect("finite occupied names")
}

/// Probe the base first, then numeric suffixes in order, including any gaps.
pub fn name_candidates(base: &str) -> impl Iterator<Item = String> + '_ {
    std::iter::once(base.to_owned()).chain((1_u64..).map(move |suffix| format!("{base}-{suffix}")))
}

#[cfg(test)]
mod tests {
    use super::{ResourceIdentity, ResourceKind::*, available_name};
    use time::OffsetDateTime;

    #[test]
    fn minute_precision_and_first_free_suffix() {
        let utc = OffsetDateTime::from_unix_timestamp(1785527459).unwrap();
        for (kind, prefix) in [
            (Orb, "orb"),
            (Spark, "spark"),
            (Cube, "cube"),
            (Vpc, "vpc"),
            (Subnet, "subnet"),
            (SecurityGroup, "sg"),
        ] {
            let base = format!("{prefix}-20260731-1950");
            assert_eq!(available_name(kind, utc, |_| false), base);
            assert_eq!(
                available_name(kind, utc, |s| s == base || s == format!("{base}-1")),
                format!("{base}-2")
            );
        }
    }

    #[test]
    fn explicit_names_are_preserved() {
        let identity = ResourceIdentity::new(Orb, Some("prod".into()), |_| true);
        assert_eq!(identity.name, "prod");
        assert_eq!(identity.id.get_version_num(), 7);
        let generated = ResourceIdentity::new(Orb, None, |_| false);
        assert!(generated.name.starts_with("orb-"));
        assert_ne!(identity.id, generated.id);
    }
}
