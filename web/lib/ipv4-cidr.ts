// Returns the inclusive IPv4 bounds, including when the input has host bits set.
export function ipv4CidrBounds(cidr: string) {
  const [address, prefix, extra] = cidr.split("/");
  const octets = address.split(".");
  if (extra !== undefined || !/^(0|[1-9]\d?)$/.test(prefix ?? "") || Number(prefix) > 32 ||
    octets.length !== 4 || !octets.every(octet => /^(0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255)) {
    return undefined;
  }
  const ip = octets.reduce((value, octet) => value * 256 + Number(octet), 0);
  const size = 2 ** (32 - Number(prefix));
  const first = Math.floor(ip / size) * size;
  return { first, last: first + size - 1 };
}

export function ipv4CidrsOverlap(left: string, right: string): boolean {
  const a = ipv4CidrBounds(left);
  const b = ipv4CidrBounds(right);
  return !!a && !!b && a.first <= b.last && b.first <= a.last;
}
