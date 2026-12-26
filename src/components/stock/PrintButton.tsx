"use client";
export const PrintButton = ({ text }: { text: string }) => (
  <button type="button" className="btn-primary !rounded-full px-5" onClick={() => window.print()}>
    {text}
  </button>
);
