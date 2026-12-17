import { readLocalResponseMeta } from "./response-interface";
export function forgetLocalConversation(userId, conversationId) {
  if (!userId || typeof window==="undefined") return;
  try {
    const meta=readLocalResponseMeta(userId);
    for(const [id,value] of Object.entries(meta)) if(value.conversationId===conversationId) delete meta[id];
    window.localStorage.setItem("arthur-response-ui:"+userId,JSON.stringify(meta));
  } catch {}
}
