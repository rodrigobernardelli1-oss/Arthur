"use client";
import { useState } from "react";
import { supabase } from "../../lib/supabase";
export default function Login() {
  const [email, setEmail] = useState(""); const [senha, setSenha] = useState(""); const [erro, setErro] = useState("");
  async function entrar(e) {
    e.preventDefault(); setErro("");
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) setErro("E-mail ou senha incorretos."); else {
      const next=new URLSearchParams(window.location.search).get("next")||"";
      window.location.href=next.startsWith("/")&&!next.startsWith("//")&&!next.includes("\\")?next:"/financeiro";
    }
  }
  return (
    <form className="login" onSubmit={entrar}>
      <h2>Arthur 3.0</h2><p className="sub">Gráfica Mega Sul</p>
      <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input type="password" placeholder="Senha" value={senha} onChange={(e) => setSenha(e.target.value)} required />
      <button type="submit">Entrar</button>{erro && <div className="erro">{erro}</div>}
    </form>
  );
}
