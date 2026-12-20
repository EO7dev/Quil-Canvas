import React from "react";
export function Row({ index }) {
  return (
    <article className="row">
      <span>Invoice</span>
      <b>{index + 1}</b>
    </article>
  );
}
