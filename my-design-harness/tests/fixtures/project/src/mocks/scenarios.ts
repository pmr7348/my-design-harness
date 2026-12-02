import { delay, http, HttpResponse, type RequestHandler } from "msw";

const gyms = [{ id: "g1", name: "#fff 체육관" }];

// screen id → state id → 그 상태를 만드는 msw 핸들러
export const scenarios = {
  "gym-list": {
    default: [http.get("/api/gyms", () => HttpResponse.json(gyms))],
    loading: [http.get("/api/gyms", async () => { await delay("infinite"); })],
    empty: [http.get("/api/gyms", () => HttpResponse.json([]))],
    error: [http.get("/api/gyms", () => new HttpResponse(null, { status: 500 }))],
  },
  "gym-detail": {
    default: [http.get("/api/gyms/:id", () => HttpResponse.json(gyms[0]))],
    loading: [http.get("/api/gyms/:id", async () => { await delay("infinite"); })],
    error: [http.get("/api/gyms/:id", () => new HttpResponse(null, { status: 500 }))],
  },
} satisfies Record<string, Record<string, RequestHandler[]>>;
