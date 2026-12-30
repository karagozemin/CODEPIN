import { Suspense, lazy } from "react";
import { Stage } from "./scene/Stage";
import { Home } from "./screens/Home";
import { useRoute } from "./ui/route";

// The entry page loads without the Stellar SDK.
const Demo = lazy(() => import("./screens/Demo"));
const Soroswap = lazy(() => import("./screens/Soroswap"));
const Fleet = lazy(() => import("./screens/Fleet"));
const LiveSwap = lazy(() => import("./screens/LiveSwap"));
const Review = lazy(() => import("./screens/Review"));
const Play = lazy(() => import("./screens/Play").then((m) => ({ default: m.Play })));
const Wallet = lazy(() => import("./screens/Wallet").then((m) => ({ default: m.Wallet })));

export function App() {
  const [page = "", ...rest] = useRoute();
  const wallet = ["approvals", "contracts", "session-keys"].includes(page);
  return (
    <>
      {!wallet && !["demo", "soroswap", "fleet", "review", "live"].includes(page) && <Stage />}
      <Suspense fallback={<div className="loading" role="status"><span className="sr">Loading</span></div>}>
        {page === "demo" ? <Demo /> : page === "soroswap" ? <Soroswap /> : page === "fleet" ? <Fleet scene={rest[0]} /> : page === "live" ? <LiveSwap /> : page === "review" ? <Review id={rest[0] ?? "before"} /> : wallet ? <Wallet page={page} rest={rest} /> : page === "play" ? <Play /> : <Home />}
      </Suspense>
    </>
  );
}
