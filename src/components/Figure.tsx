import { POSES, type Joints, type Pt } from '../data/poses';

const P = (p: Pt) => `${p[0]} ${p[1]}`;
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

function paths(j: Joints) {
  const m = j.m ?? mid(j.n, j.p);
  return {
    torso: `M${P(j.n)} Q${P(m)} ${P(j.p)}`,
    leg: `M${P(j.p)} L${P(j.k)} L${P(j.a)} L${P(j.t)}`,
    arm: `M${P(j.n)} L${P(j.e)} L${P(j.w)}`,
    leg2: `M${P(j.p)} L${P(j.k2 ?? j.k)} L${P(j.a2 ?? j.a)} L${P(j.t2 ?? j.t)}`,
    arm2: `M${P(j.n)} L${P(j.e2 ?? j.e)} L${P(j.w2 ?? j.w)}`,
  };
}

const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Anim({ attr, a, b, dur }: { attr: string; a: string | number; b: string | number; dur: number }) {
  if (reduced || a === b) return null;
  return (
    <animate
      attributeName={attr}
      dur={`${dur}s`}
      repeatCount="indefinite"
      values={`${a};${b};${a}`}
      keyTimes="0;0.5;1"
      calcMode="spline"
      keySplines="0.45 0 0.55 1;0.45 0 0.55 1"
    />
  );
}

function APath({ a, b, dur, className }: { a: string; b: string; dur: number; className: string }) {
  return (
    <path d={reduced ? b : a} className={className}>
      <Anim attr="d" a={a} b={b} dur={dur} />
    </path>
  );
}

function ACircle({ a, b, r, dur, className }: { a: Pt; b: Pt; r: number; dur: number; className: string }) {
  const s = reduced ? b : a;
  return (
    <circle cx={s[0]} cy={s[1]} r={r} className={className}>
      <Anim attr="cx" a={a[0]} b={b[0]} dur={dur} />
      <Anim attr="cy" a={a[1]} b={b[1]} dur={dur} />
    </circle>
  );
}

export function Figure({ pose, label }: { pose: string; label: string }) {
  if (pose === 'rehab') {
    return (
      <div className="figure figure-rehab" role="img" aria-label="Knee rehab">
        <svg viewBox="0 0 200 140" aria-hidden>
          <path d="M70 20 C 74 60, 82 70, 96 76 C 112 82, 118 96, 116 128" className="fig-limb" />
          <circle cx="98" cy="77" r="13" className="fig-joint" />
        </svg>
        <span>Your physio-prescribed programme</span>
      </div>
    );
  }
  const def = POSES[pose] ?? POSES.stand;
  const [A, B] = def.frames;
  const dur = def.dur ?? 3;
  const pa = paths(A);
  const pb = paths(B);
  const handR = def.hands === 'db' || def.hands === 'db2' ? 4.5 : 3;
  return (
    <figure className="figure" role="img" aria-label={`${label} demonstration`}>
      <svg viewBox="0 0 200 140" aria-hidden>
        <line x1="10" y1="128" x2="190" y2="128" className="fig-floor" />
        {def.props && <g dangerouslySetInnerHTML={{ __html: def.props }} />}
        {def.cable && <APath a={`M${P(def.cable)} L${P(A.w)}`} b={`M${P(def.cable)} L${P(B.w)}`} dur={dur} className="fig-cable" />}
        {def.band && def.band !== 'between' && <APath a={`M${P(def.band)} L${P(A.w)}`} b={`M${P(def.band)} L${P(B.w)}`} dur={dur} className="fig-band" />}
        {def.landmine && <APath a={`M${P(def.landmine)} L${P(A.w)}`} b={`M${P(def.landmine)} L${P(B.w)}`} dur={dur} className="fig-bar" />}
        <APath a={pa.leg2} b={pb.leg2} dur={dur} className="fig-limb far" />
        <APath a={pa.arm2} b={pb.arm2} dur={dur} className="fig-limb far" />
        <APath a={pa.torso} b={pb.torso} dur={dur} className="fig-limb" />
        <APath a={pa.leg} b={pb.leg} dur={dur} className="fig-limb" />
        {def.hipbar && <ACircle a={A.p} b={B.p} r={7} dur={dur} className="fig-plate" />}
        <APath a={pa.arm} b={pb.arm} dur={dur} className="fig-limb" />
        <ACircle a={A.h} b={B.h} r={7.5} dur={dur} className="fig-head" />
        {def.band === 'between' && <APath a={`M${P(A.w)} L${P(A.w2 ?? A.w)}`} b={`M${P(B.w)} L${P(B.w2 ?? B.w)}`} dur={dur} className="fig-band" />}
        {def.strap && <APath a={`M${P(A.w)} L${P(A.t)}`} b={`M${P(B.w)} L${P(B.t)}`} dur={dur} className="fig-band" />}
        {def.hands && def.hands !== 'none' && <ACircle a={A.w} b={B.w} r={handR} dur={dur} className="fig-weight" />}
        {def.hands === 'db2' && A.w2 && B.w2 && <ACircle a={A.w2} b={B.w2} r={handR} dur={dur} className="fig-weight" />}
        {def.hands === 'bar' && <APath a={`M${A.w[0] - 16} ${A.w[1]} L${A.w[0] + 16} ${A.w[1]}`} b={`M${B.w[0] - 16} ${B.w[1]} L${B.w[0] + 16} ${B.w[1]}`} dur={dur} className="fig-bar" />}
      </svg>
      {def.caption && <figcaption>{def.caption}</figcaption>}
    </figure>
  );
}
