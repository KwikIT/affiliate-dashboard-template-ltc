"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { MagnifyingGlass, XCircle, ArrowUp, CaretRight, ArrowsOut, House, Tag, CrosshairSimple, X, ChatCircleText, TreeStructure, CursorClick, ArrowsOutCardinal, Warning, UserCircle } from "@phosphor-icons/react";
import { PageHead, Avatar, Badge, Empty } from "@/components/ui";
import { RANKS, ACTIVE_PVQ } from "@/lib/data/compplan";
import { cx, num } from "@/lib/format";
import type { TreeNode, Rollup } from "../tree/nodes";
import { computeRollups, rankTier } from "../tree/nodes";
import { ancestorsOf, positionLabel, statusOf, useIsMobile, RankPill, Toast, type ById, type ToastMsg } from "../tree/treeShared";
import s from "./explorer.module.css";

/* System colours as hex ints for three.js materials — the rank tiers match the badge tones used elsewhere. */
const RANK_HEX: Record<ReturnType<typeof rankTier>, number> = { neutral: 0x97a3b6, success: 0x2abb7f, info: 0x4ecdff, brand: 0x0f60f4, purple: 0xa855f7 };
const C = { cancelled: 0xcdd5e0, dim: 0xe3e8ef, match: 0xcf9f02, selected: 0x0f60f4, edgeL: 0x0f60f4, edgeR: 0x4190d1, edgeDim: 0xcdd5e0, bg: 0xf1f4f8 };
const LEVEL_H = 13, RING = 15, MAX_DEPTH = 6;
type Leg = "both" | "left" | "right";

interface Filters { leg: Leg; minRank: number; activeOnly: boolean; showCustomers: boolean; labels: boolean }
interface SceneRefs {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; controls: OrbitControls;
  raycaster: THREE.Raycaster; pointer: THREE.Vector2; group: THREE.Group | null;
  nodeMeshes: THREE.Mesh[]; labelSprites: THREE.Sprite[]; positions: Record<string, THREE.Vector3>;
  camTarget: { look: THREE.Vector3; pos: THREE.Vector3 } | null; selRing: THREE.Mesh | null;
  hover: string | null; hoverMesh: THREE.Mesh | null; tipX: number; tipY: number; raf: number; ro: ResizeObserver | null;
}

function labelSprite(text: string, hot: boolean, sel: boolean): THREE.Sprite {
  const pad = 10, fs = 30;
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  ctx.font = `600 ${fs}px Manrope, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2, h = fs + pad * 1.4;
  cv.width = w; cv.height = h;
  const c2 = cv.getContext("2d")!;
  c2.fillStyle = sel ? "rgba(15,96,244,0.96)" : hot ? "rgba(207,159,2,0.95)" : "rgba(255,255,255,0.94)";
  const rr = 8;
  c2.beginPath(); c2.moveTo(rr, 0); c2.lineTo(w - rr, 0); c2.quadraticCurveTo(w, 0, w, rr); c2.lineTo(w, h - rr); c2.quadraticCurveTo(w, h, w - rr, h); c2.lineTo(rr, h); c2.quadraticCurveTo(0, h, 0, h - rr); c2.lineTo(0, rr); c2.quadraticCurveTo(0, 0, rr, 0); c2.fill();
  c2.font = `600 ${fs}px Manrope, sans-serif`;
  c2.fillStyle = hot || sel ? "#FFFFFF" : "#111729";
  c2.textBaseline = "middle";
  c2.fillText(text, pad, h / 2 + 1);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  spr.scale.set(w / 11, h / 11, 1);
  return spr;
}

function disposeGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = (m as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (mat) {
      for (const x of Array.isArray(mat) ? mat : [mat]) {
        const map = (x as THREE.SpriteMaterial).map;
        if (map) map.dispose();
        x.dispose();
      }
    }
  });
}

export function ExplorerScene({ nodes, meId }: { nodes: TreeNode[]; meId: string }) {
  const byId = useMemo<ById>(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);
  const rollups = useMemo(() => computeRollups(nodes), [nodes]);
  const [rootId, setRootId] = useState(meId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>({ leg: "both", minRank: 0, activeOnly: false, showCustomers: false, labels: true });
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const isMobile = useIsMobile();
  const stageRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const T = useRef<SceneRefs | null>(null);
  const latest = useRef({ rootId, selectedId, query, filters, byId, rollups, meId });
  latest.current = { rootId, selectedId, query, filters, byId, rollups, meId };
  const prevRoot = useRef(rootId);

  const root = byId[rootId] ?? byId[meId];
  const q = query.trim().toLowerCase();
  const notify = useCallback((t: ToastMsg) => setToast(t), []);

  const passes = useCallback((n: TreeNode, f: Filters) => n.rank >= f.minRank && (!f.activeOnly || n.active), []);

  /* ── camera helpers ─────────────────────────────────────────── */
  const fitAll = useCallback(() => {
    const t = T.current; if (!t) return;
    const box = new THREE.Box3();
    for (const k of Object.keys(t.positions)) box.expandByPoint(t.positions[k]);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.z, size.y) * 0.8 + 14;
    t.camTarget = { look: c.clone(), pos: new THREE.Vector3(c.x + radius * 0.9, c.y + radius * 0.85, c.z + radius * 1.15) };
  }, []);
  const focusOn = useCallback((id: string) => {
    const t = T.current; const p = t?.positions[id]; if (!t || !p) return;
    t.camTarget = { look: p.clone(), pos: new THREE.Vector3(p.x + 26, p.y + 20, p.z + 30) };
  }, []);
  const reroot = useCallback((id: string) => { if (latest.current.byId[id]) { setRootId(id); setSelectedId(id); setQuery(""); } }, []);

  /* ── Radial 3D layout: each level is a ring, children inherit an angular sector of their parent.
        Left subtree owns one half of the circle, right the other — so imbalance is visible in space. */
  const rebuild = useCallback(() => {
    const t = T.current; if (!t) return;
    const { rootId: rid, selectedId: sel, query: qq, filters: f, byId: B, rollups: RU, meId: me } = latest.current;
    if (t.group) { t.scene.remove(t.group); disposeGroup(t.group); }
    const group = new THREE.Group();
    t.group = group; t.scene.add(group);
    t.nodeMeshes = []; t.labelSprites = []; t.positions = {}; t.selRing = null; t.hoverMesh = null; t.hover = null;
    if (tipRef.current) tipRef.current.style.opacity = "0";
    const rootNode = B[rid] ?? B[me];
    const qn = qq.trim().toLowerCase();

    const placed: { n: TreeNode; depth: number; pos: THREE.Vector3 }[] = [];
    const edges: { from: THREE.Vector3; to: THREE.Vector3; color: number }[] = [];
    const place = (n: TreeNode, depth: number, a0: number, a1: number) => {
      const mid = (a0 + a1) / 2, r = depth * RING;
      const pos = new THREE.Vector3(Math.cos(mid) * r, -depth * LEVEL_H, Math.sin(mid) * r);
      t.positions[n.id] = pos;
      placed.push({ n, depth, pos });
      if (depth >= MAX_DEPTH) return;
      const span = a1 - a0;
      const kids: [string | null, number, number, "L" | "R"][] = depth === 0 && f.leg !== "both"
        ? [[f.leg === "left" ? n.leftChildId : n.rightChildId, a0, a1, f.leg === "left" ? "L" : "R"]]
        : [[n.leftChildId, a0, a0 + span / 2, "L"], [n.rightChildId, a0 + span / 2, a1, "R"]];
      for (const [cid, c0, c1, side] of kids) {
        const c = cid ? B[cid] : null;
        if (!c) continue;
        place(c, depth + 1, c0, c1);
        const dim = !passes(c, f);
        edges.push({ from: pos, to: t.positions[c.id], color: dim ? C.edgeDim : side === "R" ? C.edgeR : C.edgeL });
      }
    };
    place(rootNode, 0, 0, Math.PI * 2);

    if (edges.length) {
      const pts = new Float32Array(edges.length * 6), cols = new Float32Array(edges.length * 6), col = new THREE.Color();
      edges.forEach((e, i) => { pts.set([e.from.x, e.from.y, e.from.z, e.to.x, e.to.y, e.to.z], i * 6); col.setHex(e.color); cols.set([col.r, col.g, col.b, col.r, col.g, col.b], i * 6); });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 })));
    }

    const sphere = new THREE.SphereGeometry(1, 20, 14);
    for (const { n, depth, pos } of placed) {
      const roll = RU[n.id];
      const isMatch = qn.length > 0 && (n.name.toLowerCase().includes(qn) || n.id.toLowerCase().includes(qn));
      const dim = !passes(n, f) && depth > 0;
      const base = depth === 0 ? 3.6 : 2.1 + Math.log2(roll.count + 1) * 0.44;
      const color = n.cancelled ? C.cancelled : dim ? C.dim : isMatch ? C.match : RANK_HEX[rankTier(n.rank)];
      const mat = new THREE.MeshStandardMaterial({
        color, roughness: 0.42, metalness: 0.06,
        transparent: n.cancelled || dim, opacity: n.cancelled ? 0.35 : dim ? 0.22 : 1,
        emissive: new THREE.Color(isMatch ? C.match : color).multiplyScalar(isMatch ? 0.4 : 0.08),
      });
      const m = new THREE.Mesh(sphere, mat);
      m.position.copy(pos); m.scale.setScalar(base);
      m.userData = { id: n.id, baseScale: base };
      group.add(m); t.nodeMeshes.push(m);

      const worthLabel = depth === 0 || isMatch || n.id === sel || roll.count >= 3 || depth <= 2;
      if (f.labels && worthLabel && !dim) {
        const text = n.name.split(" ")[0] + (n.side ? ` · ${n.side}` : "") + (f.showCustomers ? ` · ${num(n.customers)} cust.` : "");
        const spr = labelSprite(text, isMatch, n.id === sel);
        spr.position.set(pos.x, pos.y + base + 2.4, pos.z);
        spr.userData = { id: n.id };
        group.add(spr); t.labelSprites.push(spr);
      }
    }

    if (sel && t.positions[sel]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.09, 8, 48), new THREE.MeshBasicMaterial({ color: C.selected, transparent: true, opacity: 0.9 }));
      const roll = RU[sel];
      const d = sel === rid ? 3.4 : 1.5 + Math.log2(roll.count + 1) * 0.42;
      ring.scale.setScalar(d + 2.2); ring.userData = { baseScale: d + 2.2 }; ring.position.copy(t.positions[sel]); ring.lookAt(t.camera.position);
      group.add(ring); t.selRing = ring;
    }
  }, [passes]);

  /* ── boot the renderer once ─────────────────────────────────── */
  useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!gl) { setWebgl(false); return; }
    setWebgl(true);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(C.bg);
    scene.fog = new THREE.Fog(C.bg, 140, 480);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    el.appendChild(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.rotateSpeed = 0.7;
    controls.minDistance = 8; controls.maxDistance = 320; controls.maxPolarAngle = Math.PI * 0.92;
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d4e2, 1.05));
    const dir = new THREE.DirectionalLight(0xffffff, 0.55); dir.position.set(30, 60, 40); scene.add(dir);

    const t: SceneRefs = { scene, camera, renderer, controls, raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(-2, -2), group: null, nodeMeshes: [], labelSprites: [], positions: {}, camTarget: null, selRing: null, hover: null, hoverMesh: null, tipX: 0, tipY: 0, raf: 0, ro: null };
    T.current = t;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      t.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      t.tipX = e.clientX - r.left; t.tipY = e.clientY - r.top;
    };
    const onLeave = () => { t.pointer.set(-2, -2); };
    /* Raycast against spheres and name tags at the current pointer; returns the node id or null. */
    const castId = (): string | null => {
      if (t.pointer.x <= -1.5 || !t.nodeMeshes.length) return null;
      t.raycaster.setFromCamera(t.pointer, camera);
      const hits = t.raycaster.intersectObjects([...t.labelSprites, ...t.nodeMeshes], false);
      return hits.length ? ((hits[0].object.userData as { id?: string }).id ?? null) : null;
    };
    // Click and double-click cast from the event itself, so touch taps and clicks without a prior move still select.
    const onClick = (e: MouseEvent) => { onMove(e as PointerEvent); const id = castId(); if (id) setSelectedId(id); };
    const onDbl = (e: MouseEvent) => { onMove(e as PointerEvent); const id = castId(); if (id) reroot(id); };
    el.addEventListener("pointermove", onMove); el.addEventListener("pointerleave", onLeave);
    el.addEventListener("click", onClick); el.addEventListener("dblclick", onDbl);

    const resize = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); };
    t.ro = new ResizeObserver(resize); t.ro.observe(el); resize();

    rebuild(); fitAll();

    /* Picking via Raycaster against spheres and name tags; the hovered node grows so you can see what you are about to click. */
    const pick = () => {
      const id = castId();
      if (id !== t.hover) {
        if (t.hoverMesh) { t.hoverMesh.scale.setScalar((t.hoverMesh.userData as { baseScale: number }).baseScale); t.hoverMesh = null; }
        if (id) { const m = t.nodeMeshes.find((x) => (x.userData as { id: string }).id === id); if (m) { m.scale.setScalar((m.userData as { baseScale: number }).baseScale * 1.35); t.hoverMesh = m; } }
        t.hover = id;
        el.style.cursor = id ? "pointer" : "grab";
        const tip = tipRef.current;
        if (tip) {
          if (!id) tip.style.opacity = "0";
          else {
            const { byId: B, rollups: RU, filters: f } = latest.current;
            const n = B[id], roll = RU[id], st = statusOf(n);
            tip.innerHTML = `<div class="${s.tipName}">${n.name}</div><div class="${s.tipMeta}">${n.id}${n.side ? ` · ${n.side} leg · level ${n.depth}` : ""}</div><div class="${s.tipMeta}" style="color:${st.tone === "success" ? "#7EE2B8" : st.tone === "danger" ? "#FD9891" : "#FDBA74"}">${st.label} · ${num(n.pvq)} PV-Q · ${RANKS[n.rank].abbr}</div><div class="${s.tipMeta}">${num(roll.count - 1)} below · ${num(roll.active)} active${f.showCustomers ? ` · ${num(roll.customers)} customers in branch` : ""}</div>`;
            tip.style.opacity = "1";
          }
        }
      }
      if (t.hover && tipRef.current) { tipRef.current.style.left = `${t.tipX + 14}px`; tipRef.current.style.top = `${t.tipY + 14}px`; }
    };

    const tick = () => {
      t.raf = requestAnimationFrame(tick);
      controls.update();
      if (t.camTarget) {
        controls.target.lerp(t.camTarget.look, 0.09); camera.position.lerp(t.camTarget.pos, 0.09);
        if (camera.position.distanceTo(t.camTarget.pos) < 0.4) t.camTarget = null;
      }
      pick();
      if (t.selRing) { const k = performance.now() * 0.002; const base = (t.selRing.userData as { baseScale: number }).baseScale; t.selRing.lookAt(camera.position); t.selRing.rotation.z = k * 0.5; t.selRing.scale.setScalar(base * (1 + Math.sin(k * 2.2) * 0.08)); }
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(t.raf);
      t.ro?.disconnect();
      el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("click", onClick); el.removeEventListener("dblclick", onDbl);
      if (t.group) disposeGroup(t.group);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      T.current = null;
    };
  }, [rebuild, fitAll, reroot]);

  /* Rebuild the scene whenever something that changes geometry or colour changes. */
  useEffect(() => {
    if (!T.current) return;
    rebuild();
    if (prevRoot.current !== rootId) { prevRoot.current = rootId; fitAll(); }
  }, [rootId, selectedId, query, filters, nodes, rebuild, fitAll]);

  /* ── derived view data ─────────────────────────────────────── */
  const rootRoll = rollups[root.id];
  const ups = ancestorsOf(root.id, byId);
  const L = root.leftChildId ? byId[root.leftChildId] : null, R = root.rightChildId ? byId[root.rightChildId] : null;
  const lc = L ? rollups[L.id].count : 0, rc = R ? rollups[R.id].count : 0, legMax = Math.max(lc, rc) || 1;
  const matches = useMemo(() => (q ? nodes.filter((n) => n.name.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)).slice(0, 14) : []), [nodes, q]);
  const sel = selectedId ? byId[selectedId] : null;
  const selRoll = sel ? rollups[sel.id] : null;
  const selL = sel?.leftChildId ? rollups[sel.leftChildId] : null, selR = sel?.rightChildId ? rollups[sel.rightChildId] : null;
  const selMax = Math.max(selL?.count ?? 0, selR?.count ?? 0) || 1;
  const kids = sel ? [sel.leftChildId, sel.rightChildId].map((id) => (id ? byId[id] : null)).filter((x): x is TreeNode => !!x) : [];
  const legend: { label: string; color: string }[] = [
    { label: "Associate", color: "#97A3B6" }, { label: "Promoter", color: "#2ABB7F" }, { label: "Executive Promoter – Executive Coordinator", color: "#4ECDFF" },
    { label: "Coach – Ambassador", color: "#0F60F4" }, { label: "Diamond Ambassador and above", color: "#A855F7" }, { label: "Cancelled (dimmed)", color: "#CDD5E0" }, { label: "Search match", color: "#CF9F02" },
  ];

  const panelInner = sel && selRoll && (
    <>
      <div className={s.asideHead}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          <Avatar name={sel.name} size={48} />
          <div style={{ display: "flex", flexDirection: "column", gap: 5, flex: "1 1 auto", minWidth: 0 }}>
            <span style={{ fontWeight: 600, fontSize: 18, lineHeight: 1.3 }}>{sel.name}</span>
            <span className="nf-row-meta nf-tabular">#{sel.id} · {positionLabel(sel, meId)}</span>
            <div className="nf-row is-wrap" style={{ gap: 4, paddingTop: 2 }}><RankPill idx={sel.rank} full /><Badge tone={statusOf(sel).tone} dot>{statusOf(sel).label}</Badge></div>
          </div>
          <button type="button" className="nf-btn is-text is-icon is-sm" onClick={() => setSelectedId(null)} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="nf-row is-wrap" style={{ gap: 6, padding: "14px 0 16px" }}>
          <button type="button" className="nf-btn is-primary is-sm" onClick={() => reroot(sel.id)}><CrosshairSimple size={15} />Re-centre here</button>
          <Link href={`/organization/distributors?member=${sel.id}`} className="nf-btn is-line is-sm"><UserCircle size={15} />Profile</Link>
          <Link href={`/organization/tree?focus=${sel.id}`} className="nf-btn is-line is-sm"><TreeStructure size={15} />2D tree</Link>
          {sel.id !== meId && <button type="button" className="nf-btn is-line is-sm" onClick={() => notify({ title: "Message drafted", body: `A message to ${sel.name.split(" ")[0]} is ready in your outbox. Sending needs the live messaging service.` })}><ChatCircleText size={15} />Message</button>}
        </div>
      </div>
      <div className={s.asideBody}>
        {(sel.cancelled || sel.pvq === 0) && (
          <div className="nf-alert is-warning"><Warning size={20} color="var(--nf-text-warning)" /><div><div className="nf-alert-title">{sel.cancelled ? "Cancelled" : "Nothing moved this qualification period"}</div><div className="nf-alert-body">{sel.cancelled ? `${sel.name.split(" ")[0]} has cancelled, so no volume counts and every figure below reads zero.` : `${sel.name.split(" ")[0]} has no qualifying volume in the rolling five weeks, so they are not active for commissions. A ${ACTIVE_PVQ} PV-Q order fixes it.`}</div></div></div>
        )}
        <div className={s.grid2}>
          {[
            { label: "Personal volume (PV-Q)", value: num(sel.pvq), flag: sel.pvq < ACTIVE_PVQ, good: sel.pvq >= ACTIVE_PVQ },
            { label: "People below them", value: num(selRoll.count - 1) },
            { label: "Active below them", value: num(selRoll.active - (sel.active ? 1 : 0)), good: selRoll.active > 0 },
            { label: "Branch PV-Q", value: num(selRoll.volume) },
            { label: "Personal customers", value: num(sel.customers) },
            { label: "Personally sponsored", value: num(sel.personallySponsoredCount), hint: `${num(sel.psActive)} active` },
          ].map((m) => <div key={m.label} className={cx(s.metric, m.flag && s.isFlag)}><span className={s.metricLabel}>{m.label}</span><span className={cx(s.metricValue, m.good && s.isGood, m.flag && s.isFlag)}>{m.value}</span>{"hint" in m && m.hint && <span className={s.metricLabel}>{m.hint}</span>}</div>)}
        </div>
        <div className="nf-col" style={{ gap: 10 }}>
          <span className={s.sectionTitle}>Their two legs</span>
          {[["Their left leg", selL, sel.legQV.left, "var(--nf-chart-series-1)"], ["Their right leg", selR, sel.legQV.right, "var(--nf-chart-series-2)"]].map(([label, rl, qv, color]) => {
            const r = rl as Rollup | null;
            return <div key={label as string} className={s.legRow}><div className={s.legHead} style={{ fontSize: 12 }}><span>{label as string}</span><b>{num(r?.count ?? 0)} people · {num(qv as number)} QV</b></div><span className={s.bar} style={{ height: 6 }}><span style={{ width: `${Math.max(3, ((r?.count ?? 0) / selMax) * 100).toFixed(1)}%`, background: color as string }} /></span></div>;
          })}
        </div>
        <div className="nf-col" style={{ gap: 10 }}>
          <span className={s.sectionTitle}>Upline path to you</span>
          <div className={s.pathBox}>
            {ancestorsOf(sel.id, byId).length === 0 && <span className="nf-row-meta" style={{ padding: "6px" }}>This is the top of your tree.</span>}
            {ancestorsOf(sel.id, byId).map((u, i) => <button key={u.id} type="button" className={s.pathBtn} onClick={() => { setSelectedId(u.id); focusOn(u.id); }}><span style={{ width: i * 8, flexShrink: 0 }} />{u.name}{u.id === meId ? " (you)" : ""}</button>)}
          </div>
        </div>
        {kids.length > 0 && (
          <div className="nf-col" style={{ gap: 10 }}>
            <span className={s.sectionTitle}>Directly below them</span>
            {kids.map((k) => <button key={k.id} type="button" className={s.kid} onClick={() => { setSelectedId(k.id); focusOn(k.id); }}><Avatar name={k.name} size={32} /><span style={{ display: "flex", flexDirection: "column", gap: 1, flex: "1 1 auto", minWidth: 0 }}><span className="nf-row-title" style={{ fontSize: 13 }}>{k.name}</span><span className="nf-row-meta" style={{ fontSize: 11 }}>{k.side} leg · {num(k.pvq)} PV-Q · {num(rollups[k.id].count - 1)} below</span></span><CaretRight size={15} color="var(--nf-neutral-300)" /></button>)}
          </div>
        )}
      </div>
    </>
  );

  return (
    <main className="nf-main is-wide" style={{ gap: 16 }}>
      <PageHead title="Downline Explorer 3D" sub="Your placement tree as rings: each level is a ring, the left leg owns one half of the circle and the right leg the other, so imbalance is visible in space. Sphere size is people below; colour is paid-as rank." actions={<Link href="/organization/tree" className="nf-btn is-line"><TreeStructure size={20} />2D tree</Link>} />

      <div className={s.filters}>
        <div className={s.searchBox}>
          <div className={s.searchField}>
            <MagnifyingGlass size={18} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find anyone by name or ID" aria-label="Find anyone by name or ID" />
            {q && <button type="button" className="nf-btn is-text is-icon is-sm" onClick={() => setQuery("")} aria-label="Clear"><XCircle size={16} /></button>}
          </div>
          {q && (
            <div className={cx("nf-menu", s.results)}>
              {matches.length === 0 && <div className="nf-menu-head">Nobody in your organization matches that.</div>}
              {matches.map((m) => <button key={m.id} type="button" className={s.resultRow} onClick={() => { setSelectedId(m.id); setQuery(""); focusOn(m.id); }}><Avatar name={m.name} size={32} /><span style={{ display: "flex", flexDirection: "column", gap: 1, flex: "1 1 auto", minWidth: 0 }}><span className="nf-row-title" style={{ fontSize: 13 }}>{m.name}</span><span className="nf-row-meta" style={{ fontSize: 11 }}>{m.id} · {RANKS[m.rank].abbr}{m.side ? ` · ${m.side}` : ""} · {num(rollups[m.id].count - 1)} below</span></span><CrosshairSimple size={16} color="var(--nf-text-brand)" /></button>)}
            </div>
          )}
        </div>
        <div className={s.seg} role="group" aria-label="Leg">
          {(["both", "left", "right"] as Leg[]).map((l) => <button key={l} type="button" className={cx(s.segBtn, filters.leg === l && s.isOn)} onClick={() => setFilters((f) => ({ ...f, leg: l }))}>{l === "both" ? "Both legs" : l === "left" ? "Left leg" : "Right leg"}</button>)}
        </div>
        <label className="nf-row" style={{ gap: 8, fontSize: 12, fontWeight: 500, color: "var(--nf-text-subtle)" }}>Rank at least
          <select className="nf-input is-sm" value={filters.minRank} onChange={(e) => setFilters((f) => ({ ...f, minRank: Number(e.target.value) }))} aria-label="Minimum rank">
            {RANKS.map((r) => <option key={r.idx} value={r.idx}>{r.name}</option>)}
          </select>
        </label>
        <button type="button" className={s.toggleRow} onClick={() => setFilters((f) => ({ ...f, activeOnly: !f.activeOnly }))} aria-pressed={filters.activeOnly}><span className={cx("nf-toggle", filters.activeOnly && "is-on")}><span /></span>Active only</button>
        <button type="button" className={s.toggleRow} onClick={() => setFilters((f) => ({ ...f, showCustomers: !f.showCustomers }))} aria-pressed={filters.showCustomers}><span className={cx("nf-toggle", filters.showCustomers && "is-on")}><span /></span>Show customer counts</button>
      </div>

      <div className={s.shell}>
        <div ref={stageRef} className={s.stage}>
          <div ref={tipRef} className={s.tip} aria-hidden="true" />
          {webgl === null && <div className={s.loading}><div className="nf-skeleton" style={{ width: 40, height: 40, borderRadius: 999 }} /><span className="nf-row-meta">Building your organization in 3D…</span></div>}
          {webgl === false && (
            <div className={s.fallback}>
              <Empty icon={<Warning size={24} />} title="3D is not available in this browser" body="WebGL is switched off or unsupported here, so the explorer cannot draw your organization. The 2D tree shows the same people." action={<Link href="/organization/tree" className="nf-btn is-primary">Open the Downline Tree</Link>} />
            </div>
          )}

          <div className={s.overlayL}>
            <div className={cx(s.glass, s.crumbBar)}>
              {ups.length > 0 && <><button type="button" className={s.crumb} onClick={() => reroot(ups[ups.length - 1].id)}><ArrowUp size={14} />Up</button><span style={{ width: 1, height: 16, background: "var(--nf-neutral-200)", margin: "0 4px", flexShrink: 0 }} /></>}
              {[...ups, root].map((n, i, arr) => <button key={n.id} type="button" className={cx(s.crumb, i === arr.length - 1 && s.isLast)} onClick={() => reroot(n.id)}>{n.id === meId ? "You" : `${n.name.split(" ")[0]}${n.side ? ` ${n.side}` : ""}`}{i < arr.length - 1 && <CaretRight size={11} color="var(--nf-neutral-300)" />}</button>)}
            </div>
            <div className={cx(s.glass, s.statCard)}>
              <span className={s.statTitle}>{root.name}{root.id === meId ? " — your whole org" : ""}</span>
              <div className="nf-col" style={{ gap: 5 }}>
                <div className={s.statRow}><span>People below</span><b>{num(rootRoll.count - 1)}</b></div>
                <div className={s.statRow}><span>Active ({ACTIVE_PVQ}+ PV-Q)</span><b>{num(rootRoll.active)}</b></div>
                <div className={s.statRow}><span>Branch PV-Q</span><b>{num(rootRoll.volume)}</b></div>
                {filters.showCustomers && <div className={s.statRow}><span>Customers in branch</span><b>{num(rootRoll.customers)}</b></div>}
              </div>
              <div className={s.hr} />
              {[["Left leg", lc, "var(--nf-chart-series-1)"], ["Right leg", rc, "var(--nf-chart-series-2)"]].map(([label, c, color]) => <div key={label as string} className={s.legRow}><div className={s.legHead}><span><span className={s.dot} style={{ background: color as string }} />{label as string}</span><b>{num(c as number)}</b></div><span className={s.bar}><span style={{ width: `${Math.max(3, ((c as number) / legMax) * 100).toFixed(1)}%`, background: color as string }} /></span></div>)}
              <span className={s.advice}>{lc === rc ? "Both legs are even. The smaller leg is what pays." : `Your ${lc < rc ? "left" : "right"} leg is ${num(Math.abs(lc - rc))} people lighter. Place new enrollments there.`}</span>
            </div>
          </div>

          <div className={s.overlayR}>
            <div className={cx(s.glass, s.viewBtns)}>
              <button type="button" className={s.viewBtn} title="Fit the whole organization" onClick={fitAll}><ArrowsOut size={18} /></button>
              <button type="button" className={s.viewBtn} title="Back to you" onClick={() => reroot(meId)}><House size={18} /></button>
              <button type="button" className={cx(s.viewBtn, filters.labels && s.isOn)} title={filters.labels ? "Hide labels" : "Show labels"} onClick={() => setFilters((f) => ({ ...f, labels: !f.labels }))}><Tag size={18} weight={filters.labels ? "fill" : "regular"} /></button>
              <button type="button" className={s.viewBtn} title="Centre on selection" onClick={() => { if (selectedId) focusOn(selectedId); }}><CrosshairSimple size={18} /></button>
            </div>
            <div className={cx(s.glass, s.legend)}>
              <span className={s.legendTitle}>Node colour · paid-as rank</span>
              {legend.map((l) => <span key={l.label} className={s.legendRow}><span className={s.legendDot} style={{ background: l.color }} />{l.label}</span>)}
              <div className={s.hr} style={{ margin: "2px 0" }} />
              <span style={{ fontSize: 10, color: "var(--nf-text-disabled)" }}>Size = people below them</span>
            </div>
          </div>

          <div className={s.hint}>
            <span><CursorClick size={14} color="var(--nf-green-300)" />Click a node to inspect</span>
            <span><CursorClick size={14} color="var(--nf-green-300)" />Double-click to re-centre</span>
            <span><ArrowsOutCardinal size={14} color="var(--nf-green-300)" />Drag to orbit · scroll to zoom</span>
          </div>
        </div>

        {sel && !isMobile && <aside className={s.aside} aria-label={sel.name}>{panelInner}</aside>}
      </div>

      {sel && isMobile && (
        <div className="nf-scrim" style={{ padding: 0 }} onClick={() => setSelectedId(null)}>
          <aside className="nf-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={sel.name}>{panelInner}</aside>
        </div>
      )}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </main>
  );
}
