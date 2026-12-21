import React from "react";
export function Card({ id, override }) {
  return (
    <article
      id={id}
      className="product"
      style={override ? { width: 300 } : undefined}
    >
      Balance
    </article>
  );
}
