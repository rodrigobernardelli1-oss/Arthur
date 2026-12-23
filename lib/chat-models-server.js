const safe=(value,fallback)=>/^[a-zA-Z0-9._:/-]{1,100}$/.test(value||"")?value:fallback;
export function chatModels(){
 const openai=Boolean(process.env.OPENAI_API_KEY||process.env.OPENAI_API_KEY_2);
 const gemini=Boolean(process.env.GOOGLE_GEMINI_API_KEY||process.env.GOOGLE_GEMINI_API_KEY_2||process.env.GOOGLE_GEMINI_API_KEY_3||process.env.GEMINI_API_KEY||process.env.GEMINI_API_KEY_2||process.env.GEMINI_API_KEY_3);
 const models=[];
 function add(id,provider,model,label){models.push({id,provider,model,label});}
 if(openai){
  add("openai-fast","openai",safe(process.env.OPENAI_FAST_MODEL,"gpt-4.1-mini"),"GPT-4.1 mini");
  add("openai-standard","openai",safe(process.env.OPENAI_MODEL,"gpt-4.1"),"GPT · principal");
 }
 if(gemini){
  add("gemini-fast","gemini",safe(process.env.GEMINI_FAST_MODEL,"gemini-3.1-flash-lite"),"Gemini · rápido");
  add("gemini-standard","gemini",safe(process.env.GEMINI_MODEL,"gemini-3.8-flash"),"Gemini · principal");
 }
 if(process.env.ENABLE_PAID_AI_GATEWAY==="true"&&process.env.AI_GATEWAY_API_KEY)
  add("gateway","gateway",safe(process.env.AI_GATEWAY_MODEL,"openai/gpt-4.1"),"AI Gateway");
 return models;
}
export function selectedChatModel(id){return chatModels().find(m=>m.id===id)||null;}

