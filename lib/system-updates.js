// Para adicionar uma atualização, coloque a imagem em public/atualizacoes
// e acrescente um item no início desta lista.
export const systemUpdates = [
  {
    slug: "busca-e-confirmacao",
    date: "2026-12-23",
    title: "Novidades do Arthur 3.0",
    subtitle: "Busca e confirmação de ações",
    image: "/atualizacoes/novidades-arthur-3.webp",
    sections: [
      { title: "Busca nas conversas", text: "Abra os três pontinhos de um chat e selecione Buscar. Digite uma palavra ou frase para destacar as ocorrências, ver a quantidade e navegar entre os resultados." },
      { title: "Lançamentos com confirmação", text: "Quando o Arthur preparar uma alteração, o link Lançar informação no banco de dados permite revisar os dados e escolher Lançar ou Não." },
      { title: "Revisão de exclusões", text: "A interface também oferece revisão de exclusões antes da confirmação. A execução de exclusões depende da atualização correspondente no Supabase." }
    ]
  }
];
export function updateDate(value) {
  const [y,m,d]=value.split("-");
  return [d,m,y].join("/");
}
