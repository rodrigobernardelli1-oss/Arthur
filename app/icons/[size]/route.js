import { ImageResponse } from "next/og";
export const runtime="edge";
export async function GET(request,{params}) {
  const size=Number(params.size);
  if (![180,192,512].includes(size)) return new Response("Not found",{status:404});
  const svg=<svg width={size} height={size} viewBox="0 0 512 512">
    <rect width="512" height="512" fill="#10141d"/>
    <path fill="#f7f8fb" fillRule="evenodd" d="M256 64 466 448H359L256 250 153 448H46L256 64ZM256 213 384 428H128L256 213Z"/>
    <path d="M49 447C117 382 190 338 286 311" fill="none" stroke="#2fe0ae" strokeWidth="18" strokeLinecap="round"/>
    <circle cx="309" cy="305" r="28" fill="#10141d"/><circle cx="309" cy="305" r="20" fill="#2fe0ae"/>
  </svg>;
  return new ImageResponse(svg,{width:size,height:size});
}
