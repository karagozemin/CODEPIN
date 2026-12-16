import { Suspense, lazy } from "react";
import { Stage } from "./scene/Stage";
import { Home } from "./screens/Home";
import { useRoute } from "./ui/route";

// The entry page loads without the Stellar SDK.
const Play = lazy(() => import("./screens/Play").then((m) => ({ default: m.Play })));
const Wallet = lazy(() => import("./screens/Wallet").then((m) => ({ default: m.Wallet })));

export function App() {
  const [page = "", ...rest] = useRoute();
  const wallet = ["approvals", "contracts", "session-keys"].includes(page);
  return (
    <>
      {!wallet && <Stage />}
      <Suspense fallback={<div className="loading" role="status"><span className="sr">Loading</span></div>}>
        {wallet ? <Wallet page={page} rest={rest} /> : page === "play" ? <Play /> : <Home />}
      </Suspense>
    </>
  );
}
