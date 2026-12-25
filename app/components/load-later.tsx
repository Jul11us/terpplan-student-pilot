"use client";

import { lazy, Suspense, type ComponentType } from "react";

const inChinese = () => typeof document !== "undefined" && document.documentElement.lang.startsWith("zh");

function Loading() {
  return <p role="status" className="py-4 text-sm text-[#595959]">{inChinese() ? "正在加载…" : "Loading…"}</p>;
}

// After a new version is published, a page left open may ask for a file that is gone.
function LoadFailed() {
  return <p role="alert" className="my-4 rounded-xl border border-[#ecd67a] bg-[#fff8d9] px-4 py-3 text-sm text-[#665000]">
    {inChinese() ? "这部分没有加载出来，可能是网络问题，或网站刚更新过。" : "This part did not load. The network may be down, or the site was just updated."}{" "}
    <button type="button" className="min-h-11 font-semibold underline" onClick={() => window.location.reload()}>{inChinese() ? "刷新页面" : "Reload the page"}</button>
  </p>;
}

// A part of a page that is downloaded when it is first shown, so the page itself opens sooner. Rendered in the
// browser only: mount it after a click or once the saved plan is read, not in the server's HTML.
export function loadLater<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  const Part = lazy(() => load().then((part) => ({ default: part }), () => ({ default: LoadFailed as ComponentType<Props> })));
  return function LoadLater(props: Props) {
    return <Suspense fallback={<Loading />}><Part {...props} /></Suspense>;
  };
}
