import React from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <main>
    <article id="card" className="base md:wide">
      Balance
    </article>
    <div id="equal">Same</div>
    <div id="important">Important</div>
    <div id="box">Box</div>
    <div id="width">Logical</div>
    <button>Inherited</button>
    {[0, 1].map((id) => (
      <section key={id} hidden={id === 1}>
        Repeated
      </section>
    ))}
  </main>,
);
