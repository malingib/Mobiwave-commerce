import { isIP } from "node:net";
import { connect } from "node:tls";

export function isPublicAddress(address: string) {
  const version = isIP(address);
  if (version === 4) {
    const parts = address.split(".").map(Number);
    const [a, b, c] = parts;
    if (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113)
    ) return false;
    return true;
  }
  if (version === 6) {
    const value = address.toLowerCase();
    if (value.startsWith("::ffff:")) return false;
    const segments = value.split(":");
    const firstHextet = Number.parseInt(segments[0] || "0", 16);
    if (!Number.isInteger(firstHextet) || firstHextet < 0x2000 || firstHextet > 0x3fff) return false;
    const secondHextet = Number.parseInt(segments[1] || "0", 16);
    // Reject IETF special-purpose 2001::/23, the documentation prefix, and 6to4.
    if (firstHextet === 0x2001 && (secondHextet <= 0x01ff || secondHextet === 0x0db8)) return false;
    if (firstHextet === 0x2002) return false;
    return true;
  }
  return false;
}

export function isVercelDnsTarget(targets: string[], ipv4: string[]) {
  const cnameReady = targets.some(target =>
    target.toLowerCase().replace(/\.$/, "") === "cname.vercel-dns.com"
  );
  return cnameReady || ipv4.includes("76.76.21.21");
}

export async function hasValidTlsCertificate(hostname: string, addresses: string[]) {
  for (const address of addresses.filter(isPublicAddress)) {
    const valid = await new Promise<boolean>(resolve => {
      const socket = connect({
        host: address,
        port: 443,
        servername: hostname,
        rejectUnauthorized: true,
        timeout: 8000,
      });
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(value);
      };
      socket.once("secureConnect", () => finish(socket.authorized));
      socket.once("error", () => finish(false));
      socket.once("timeout", () => finish(false));
    });
    if (valid) return true;
  }
  return false;
}
