/** The entry page: what goes wrong, shown on one block, and what CODEPIN changes. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EVIDENCE_URL, EXPLORER, REPO_URL, ROUTER, TREASURY } from "../lib/constants";
import { useScene } from "../scene/Stage";
import type { BlockScene } from "../scene/scene";
import { Logo } from "../ui/Logo";

const LABEL = `${TREASURY.router.slice(0, 10)}…${TREASURY.router.slice(-8)}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Where the block sits: beside the text, or above it on narrow screens. */
export const side = (small = 0.9) => innerWidth > 1240 ? { x: 0.235, y: 0.03, zoom: 0.94 } : innerWidth > 900 ? { x: 0.255, y: 0.02, zoom: 0.68 } : { x: 0, y: -0.2 - (0.9 - small) * 0.4, zoom: small };

/** What the block does in each section. `on()` turns false as soon as another section takes over. */
const ACTS: ((s: BlockScene, on: () => boolean) => Promise<void>)[] = [
  async (s) => { s.setCode(ROUTER.honest); s.showKey(ROUTER.honest); s.setCoins(0); },
  async (s, on) => {
    s.hideKey(); s.setCoins(0); s.setCode(ROUTER.honest);
    await pause(900);
    if (on()) s.setCode(ROUTER.malicious, true);
  },
  async (s, on) => {
    s.hideKey(); s.setCode(ROUTER.malicious, true); s.setCoins(10);
    await pause(900);
    for (let i = 9; i >= 8 && on(); i--) { await s.offerCoin(i); if (on()) await s.takeCoin(i); await pause(500); if (i === 9) break; }
  },
  async (s, on) => {
    s.setCode(ROUTER.malicious, true); s.showKey(ROUTER.honest); s.setCoins(10);
    await pause(1000);
    if (!on()) return;
    await s.offerCoin(9); s.readyKey(); await pause(350);
    if (!on()) return;
    await s.drop(); await s.returnCoin(9); await pause(900);
    if (on()) s.liftKey();
  },
  async (s, on) => { s.setCoins(0); s.setCode(ROUTER.honest); s.showKey(ROUTER.honest); await pause(1200); if (on()) { s.readyKey(); await pause(300); if (on()) await s.drop(); } },
];

export function Home() {
  const scene = useScene();
  const [act, setAct] = useState(0);
  const turn = useRef(0);
  const sections = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    document.title = "CODEPIN: approve the code, not just the address";
    const seen = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setAct(sections.current.indexOf(e.target as HTMLElement))), { rootMargin: "-49% 0px -49% 0px" });
    sections.current.forEach((x) => x && seen.observe(x));
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    if (!scene) return;
    scene.setLabel(LABEL);
    const place = () => scene.setView(side());
    scene.setView(side(), act === 0);
    addEventListener("resize", place);
    const me = ++turn.current;
    void ACTS[act](scene, () => turn.current === me);
    return () => { turn.current++; removeEventListener("resize", place); };
  }, [scene, act]);

  const section = (i: number, children: ReactNode) => <section ref={(x) => { sections.current[i] = x; }} className={`act ${act === i ? "on" : ""}`}><div className="copy">{children}</div></section>;
  return (
    <div className="home">
      <header className="homebar"><Logo /><a href={EVIDENCE_URL}>Evidence</a><a href={REPO_URL} target="_blank" rel="noreferrer">GitHub</a><a className="btn gold" href="#/demo" aria-label="Interactive demo"><span>Interactive </span>Demo</a><a className="btn ink" href="#/play">Open app</a></header>
      <main>
        {section(0, <>
          <h1>Approve the code, not just the address.</h1>
          <p className="lede">A Stellar contract can change code after you sign. V1 checks the router. V2 also checks the pool and net swap amounts.</p>
          <div className="row starts"><a className="btn gold big" href="#/play">Try V1 on Testnet</a><span className="trial-links"><a className="replay" href="#/soroswap">Verify Soroswap</a><a className="replay" href="#/fleet">Replay five pools</a><a className="replay" href="#/live">Try V2 swap</a><a className="replay" href="#/review">Replay without a passkey</a></span></div>
          <Toy scene={scene} active={act === 0} stop={() => { turn.current++; }} />
        </>)}
        {section(1, <>
          <h2>The address stays. The code changes.</h2>
          <p className="lede">You approve a swap. While the treasury waits for a second signature, the router owner upgrades the contract.</p>
        </>)}
        {section(2, <>
          <h2>Your signature doesn't notice.</h2>
          <p className="lede">The treasury signs the swap separately from the transaction. After the upgrade, a relayer can still use that approval with the new code.</p>
          <p className="proof">Testnet treasury · <a href={`${EXPLORER}/tx/${TREASURY.normal}`} target="_blank" rel="noreferrer">100 base units of IN spent, zero OUT received</a></p>
        </>)}
        {section(3, <>
          <h2>A pinned signature has to fit.</h2>
          <p className="lede">V1 Route Guard checks the router’s fingerprint against your signed approval. A mismatch stops the call before the router runs.</p>
          <p className="proof">Separate pinned approval · <a href={`${EXPLORER}/tx/${TREASURY.pinned}`} target="_blank" rel="noreferrer">refused, no swap tokens moved</a></p>
        </>)}
        {section(4, <>
          <h2>Try the router upgrade.</h2>
          <p className="lede">Sign a V1 swap two ways with a passkey. Upgrade the router and compare the results on Testnet.</p>
          <div className="row">
            <a className="btn gold big" href="#/play">Start</a>
            <a className="replay" href={`${EVIDENCE_URL}#walkthrough`}>No passkey? Replay the treasury swap</a>
          </div>
          <p className="fine">V1 checks the direct target. V2 checks selected contracts and net balance changes. Neither protects deposits. Testnet only, unaudited.</p>
        </>)}
      </main>
    </div>
  );
}

/** Swap the code and press the key, right on the first screen. */
function Toy({ scene, active, stop }: { scene: BlockScene | null; active: boolean; stop: () => void }) {
  const [swapped, setSwapped] = useState(false);
  const [said, setSaid] = useState<"" | "fits" | "jams">("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!active) { setSwapped(false); setSaid(""); } }, [active]);
  if (!scene) return null;
  const swap = () => { stop(); setSaid(""); scene.liftKey(); scene.setCode(swapped ? ROUTER.honest : ROUTER.malicious, !swapped); setSwapped(!swapped); };
  const press = async () => {
    stop(); setBusy(true); setSaid("");
    scene.readyKey(); await pause(260);
    const fits = await scene.drop();
    setSaid(fits ? "fits" : "jams");
    await pause(fits ? 1500 : 1300);
    scene.liftKey(); setBusy(false);
  };
  return (
    <div className="toy">
      <div className="row"><button className="btn" onClick={swap} disabled={busy}>{swapped ? "Put the code back" : "Replace the code"}</button><button className="btn" onClick={() => void press()} disabled={busy}>Press the key</button></div>
      <p role="status" className={said}>{said === "fits" ? "It fits. The call runs." : said === "jams" ? "It doesn't fit. The call is refused." : swapped ? "Same address, different code. Will the key still fit?" : "Local preview. The block represents code and the key represents approval."}</p>
    </div>
  );
}
