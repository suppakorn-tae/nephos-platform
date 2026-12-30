import { mockReservedRanges } from "./reserved-ranges.mjs";

export const originalCidr = "192.168.50.0/24";
export const revisedCidr = "172.22.16.0/20";

export async function mockRemoval(page) {
  const state = await mockReservedRanges(page);
  const original = state.ranges.find(range => range.cidr === originalCidr);
  state.version = '"range-1"';
  state.deletes = [];
  state.failure = undefined;

  await page.route(`**/api/v1/admin/reserved-ranges/${original.id}`, async route => {
    const request = route.request();
    const target = state.ranges.find(range => range.id === original.id);
    if (!target) return route.fulfill({ status: 404 });
    if (request.method() === "GET") return route.fulfill({ json: target, headers: { ETag: state.version } });
    if (request.method() !== "DELETE") return route.fulfill({ status: 405 });
    const etag = request.headers()["if-match"];
    state.deletes.push({ etag, body: request.postData() });
    if (state.failure === 412) {
      state.failure = undefined;
      state.version = '"range-2"';
      state.ranges = state.ranges.map(range => range.id === original.id
        ? { ...range, cidr: revisedCidr, label: "Training LAN", conflicting_vpcs: [{ id: range.conflicting_vpcs[0].id, name: "training-vpc" }] }
        : range);
      state.ranges.push({ ...original, id: original.id.slice(0, -2) + "35", cidr: "172.22.31.128/25", label: "Training router",
        conflicting_vpcs: [] });
      return route.fulfill({ status: 412 });
    }
    if (state.failure) return route.fulfill({
      status: state.failure, contentType: "application/problem+json",
      body: JSON.stringify({ detail: "The reservation could not be removed.", request_id: "a66-request" }),
    });
    if (etag !== state.version) return route.fulfill({ status: 412 });
    state.ranges = state.ranges.filter(range => range.id !== original.id);
    return route.fulfill({ status: 204 });
  });
  return state;
}
