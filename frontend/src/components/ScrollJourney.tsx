import { useEffect, useRef } from "react";

const steps = [
  ["Confirm your profile", "Your CV, coursework, and evidence. Reviewed by you."],
  ["Explore roles", "See how your skills relate to real job requirements."],
  ["Choose a gap", "Pick one skill to focus on. Know why it matters."],
  ["Build evidence", "Follow your roadmap. Make something you can show."],
  ["Apply externally", "Open the original posting and take your next step."],
];

export function ScrollJourney() {
  const root = useRef<HTMLDivElement>(null);
  const percentage = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const paint = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const progress = reduced.matches ? 1 : Math.max(0, Math.min(1, (window.innerHeight * .78 - rect.top) / (rect.height * .85)));
      element.querySelectorAll<SVGPathElement>(".journey-draw").forEach(path => { path.style.strokeDashoffset = String(1 - progress); });
      element.querySelectorAll<SVGCircleElement>("[data-waypoint]").forEach(node => {
        const active = progress >= Number(node.dataset.waypoint) / 4;
        node.style.fill = active ? "#ecedef" : "#111";
        node.style.stroke = active ? "#ecedef" : "#45494c";
      });
      if (percentage.current) percentage.current.textContent = `${Math.round(progress * 100)}%`;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reduced.addEventListener("change", schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); reduced.removeEventListener("change", schedule); };
  }, []);

  const path = "M70 85H155C220 85 200 185 270 185H330C400 185 380 85 450 85H590C660 85 640 185 710 185H820C890 185 870 85 940 85H1090";
  return <div className="scroll-journey" ref={root}>
    <div className="journey-caption"><span>YOUR PATH, AT YOUR PACE</span><span aria-hidden="true">SCROLL TO TRACE <span ref={percentage}>0%</span></span></div>
    <div className="journey-stage">
      <svg className="journey-desktop" viewBox="0 0 1160 280" fill="none" aria-hidden="true">
        <path d={path} stroke="#292d30" strokeWidth="1.5"/>
        <path className="journey-draw" d={path} pathLength="1" stroke="#ecedef" strokeWidth="2" strokeDasharray="1" strokeDashoffset="1"/>
        {[70,330,590,820,1090].map((x,i)=><circle key={i} data-waypoint={i} cx={x} cy={i % 2 ? 185 : 85} r="5" strokeWidth="1.5"/>)}
      </svg>
      <svg className="journey-mobile" viewBox="0 0 40 580" preserveAspectRatio="none" fill="none" aria-hidden="true">
        <path d="M20 25V545" stroke="#292d30" strokeWidth="1.5"/>
        <path className="journey-draw" d="M20 25V545" pathLength="1" stroke="#ecedef" strokeWidth="2" strokeDasharray="1" strokeDashoffset="1"/>
        {steps.map((_,i)=><circle key={i} data-waypoint={i} cx="20" cy={25+i*130} r="4" strokeWidth="1.5"/>)}
      </svg>
      <ol className="journey-labels">{steps.map(([title, text], i)=><li key={title}><span className="journey-index">0{i+1}</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
    </div>
    <p className="journey-footnote">A guide to the process. Your scroll position does not represent skill completion.</p>
  </div>;
}
