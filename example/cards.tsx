import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Eye, EyeOff } from "lucide-react";
import "./base.css";
function Card({
  id,
  number,
  name,
}: {
  id: string;
  number: string;
  name: string;
}) {
  const [show, toggle] = useState(false);
  return (
    <section>
      <article id={id}>
        <svg
          viewBox="0 0 320 184"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {Array.from({ length: 58 }, (_, i) => (
            <path
              key={i}
              d={`M ${45 + i * 3} 225 C ${355 - i * 3} ${170 - i} ${100 + i * 4} ${-40 + i * 4} 362 ${i * 3 - 15}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="0.85"
              opacity=".67"
            />
          ))}
        </svg>
        <header>
          <strong>
            <span>◒</span> Orbit
          </strong>
          <button
            aria-label={show ? "Hide digits" : "Reveal digits"}
            onClick={() => toggle(!show)}
          >
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </header>
        <footer>
          <div>
            <small>{name}</small>
            <div>
              {show ? "4242" : "••••"} {number}
            </div>
          </div>
          <b />
        </footer>
      </article>
    </section>
  );
}
createRoot(document.querySelector("#root")!).render(
  <>
    <Card id="operating" number="4082" name="Operating" />
    <Card id="reserve" number="6814" name="Reserve" />
  </>,
);
