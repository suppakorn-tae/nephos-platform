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
#[derive(Debug)]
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
        let id = Uuid::now_v7();
        let name = requested.unwrap_or_else(|| {
            let (seconds, _) = id.get_timestamp().expect("UUIDv7 timestamp").to_unix();
            let utc =
                OffsetDateTime::from_unix_timestamp(seconds as i64).expect("current UTC time");
            available_name(kind, utc, occupied)
        });
        Self { id, name }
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
    let mut candidate = base.clone();
    let mut suffix = 0_u64;
    while occupied(&candidate) {
        suffix += 1;
        candidate = format!("{base}-{suffix}");
    }
    candidate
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
