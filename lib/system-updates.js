export const systemUpdates = [
  {
    slug: "novidades-2026-12-23",
    date: "2026-12-23",
    title: "Novidades do Arthur 3.0",
    subtitle: "Comandos, rolagem e privacidade",
    image: "/atualizacoes/novidades-comandos-rolagem.webp",
    sections: [
      { title: "Comandos no chat", text: "Use / no campo de mensagem para acessar os comandos disponíveis e escolher uma ação para a conversa." },
      { title: "Voltar ao fim da conversa", text: "Ao subir no histórico, use o botão de seta para retornar suavemente às mensagens mais recentes." },
      { title: "Busca e navegação", text: "No menu do chat, selecione Buscar para localizar palavras e frases, conferir a quantidade de ocorrências e navegar entre elas." },
      { title: "Revisão de lançamentos", text: "Quando houver uma ação para registrar ou excluir dados, revise os detalhes e confirme a operação antes de alterar os módulos." },
      { title: "Arquivos e tarefas", text: "Acompanhe o andamento das tarefas e consulte os anexos na conversa. A continuidade em segundo plano depende do processamento no servidor." },
      { title: "Privacidade e segurança", text: "Revise os acessos da sua conta e as opções de privacidade nas configurações do sistema." }
    ]
  },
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
  if (!value) return "";
  const [y,m,d]=value.slice(0,10).split("-");
  return [d,m,y].join("/");
}
