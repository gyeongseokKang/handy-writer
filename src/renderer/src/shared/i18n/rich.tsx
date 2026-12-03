import { Fragment, type ReactNode } from "react";

/** 번역된 글 안의 {이름} 자리를 React 노드(링크·강조·코드 등)로 채운다. t()로 만든 글을 넘긴다. */
export function rich(text: string, parts: Record<string, ReactNode>): ReactNode[] {
  return text.split(/(\{\w+\})/).map((chunk, index) => {
    const name = /^\{(\w+)\}$/.exec(chunk)?.[1];
    return name !== undefined && name in parts ? <Fragment key={index}>{parts[name]}</Fragment> : chunk;
  });
}
