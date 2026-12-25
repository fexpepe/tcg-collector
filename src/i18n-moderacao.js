// Textos do aviso de moderação (src/aviso-moderacao.js). Pacote separado: quase
// ninguém vê esta janela, então ele só desce quando há o que avisar, e nas
// Configurações. Merge por IDIOMA (não na raiz), então a ordem não importa.
//
// Os prazos (30 dias para pedir revisão, 15 para responder) são os mesmos das
// Regras da comunidade em /terms: mudou aqui, mude lá.
(function () {
  const M = (window.TCG_MESSAGES = window.TCG_MESSAGES || {});

  M.pt = Object.assign(M.pt || {}, {
    "mod.titulo.conta": "Sua conta não pode mais publicar",
    "mod.titulo.link": "Um link seu saiu do ar",
    "mod.titulo.links": "Links seus saíram do ar",
    "mod.conta": "Seu perfil e seus links públicos saíram do ar em {data}. Sua coleção continua aqui, e só você a vê.",
    "mod.link": "“{nome}” saiu do ar em {data}. Ninguém além de você consegue abrir.",
    "mod.motivo": "Motivo: {motivo}.",
    "mod.quem": "Quem decidiu foi uma pessoa, não um programa, com base nas",
    "mod.regras": "Regras da comunidade",
    "mod.recurso": "Acha que foi engano? Peça uma revisão em até 30 dias. Respondemos por e-mail em até 15 dias.",
    "mod.pedir": "Pedir revisão",
    "mod.entendi": "Entendi",
    "mod.email.assunto": "Pedido de revisão: {nome}",
    "mod.email.corpo": "Conte por que você acha que foi engano:",
    "mod.email.ref": "Não apague esta linha: {ref}",
    "mod.secao": "Fora do ar",
    "mod.nome.conta": "Perfil e links públicos",
    "mod.nome.deck": "Deck sem nome",
    "mod.nome.binder": "Binder sem nome",
    "mod.nome.collection": "Coleção compartilhada",
    "mod.desde": "Desde {data}. {motivo}.",
    "mod.motivo.golpe": "golpe ou venda falsa",
    "mod.motivo.ofensivo": "ofensa, ódio ou ameaça",
    "mod.motivo.sexual": "conteúdo sexual",
    "mod.motivo.menor": "risco para criança ou adolescente",
    "mod.motivo.falso": "se passa por outra pessoa",
    "mod.motivo.direitos": "usa conteúdo sem permissão",
    "mod.motivo.spam": "spam ou propaganda",
    "mod.motivo.outro": "contra as Regras da comunidade"
  });

  M.en = Object.assign(M.en || {}, {
    "mod.titulo.conta": "Your account can no longer publish",
    "mod.titulo.link": "One of your links was taken down",
    "mod.titulo.links": "Some of your links were taken down",
    "mod.conta": "Your profile and public links were taken down on {data}. Your collection is still here, and only you can see it.",
    "mod.link": "“{nome}” was taken down on {data}. No one but you can open it.",
    "mod.motivo": "Reason: {motivo}.",
    "mod.quem": "A person made this decision, not a program, based on the",
    "mod.regras": "Community rules",
    "mod.recurso": "Think it was a mistake? Ask for a review within 30 days. We answer by email within 15 days.",
    "mod.pedir": "Ask for a review",
    "mod.entendi": "Got it",
    "mod.email.assunto": "Review request: {nome}",
    "mod.email.corpo": "Tell us why you think it was a mistake:",
    "mod.email.ref": "Please keep this line: {ref}",
    "mod.secao": "Taken down",
    "mod.nome.conta": "Profile and public links",
    "mod.nome.deck": "Untitled deck",
    "mod.nome.binder": "Untitled binder",
    "mod.nome.collection": "Shared collection",
    "mod.desde": "Since {data}. {motivo}.",
    "mod.motivo.golpe": "scam or fake sale",
    "mod.motivo.ofensivo": "abuse, hate or threats",
    "mod.motivo.sexual": "sexual content",
    "mod.motivo.menor": "risk to a child or teenager",
    "mod.motivo.falso": "pretends to be someone else",
    "mod.motivo.direitos": "uses content without permission",
    "mod.motivo.spam": "spam or advertising",
    "mod.motivo.outro": "against the Community rules"
  });

  M.es = Object.assign(M.es || {}, {
    "mod.titulo.conta": "Tu cuenta ya no puede publicar",
    "mod.titulo.link": "Uno de tus enlaces fue retirado",
    "mod.titulo.links": "Algunos de tus enlaces fueron retirados",
    "mod.conta": "Tu perfil y tus enlaces públicos fueron retirados el {data}. Tu colección sigue aquí, y solo tú la ves.",
    "mod.link": "«{nome}» fue retirado el {data}. Nadie más que tú puede abrirlo.",
    "mod.motivo": "Motivo: {motivo}.",
    "mod.quem": "Lo decidió una persona, no un programa, según las",
    "mod.regras": "Reglas de la comunidad",
    "mod.recurso": "¿Crees que fue un error? Pide una revisión en un plazo de 30 días. Respondemos por correo en un máximo de 15 días.",
    "mod.pedir": "Pedir revisión",
    "mod.entendi": "Entendido",
    "mod.email.assunto": "Solicitud de revisión: {nome}",
    "mod.email.corpo": "Cuéntanos por qué crees que fue un error:",
    "mod.email.ref": "No borres esta línea: {ref}",
    "mod.secao": "Retirado",
    "mod.nome.conta": "Perfil y enlaces públicos",
    "mod.nome.deck": "Mazo sin nombre",
    "mod.nome.binder": "Binder sin nombre",
    "mod.nome.collection": "Colección compartida",
    "mod.desde": "Desde el {data}. {motivo}.",
    "mod.motivo.golpe": "estafa o venta falsa",
    "mod.motivo.ofensivo": "ofensa, odio o amenaza",
    "mod.motivo.sexual": "contenido sexual",
    "mod.motivo.menor": "riesgo para un niño o adolescente",
    "mod.motivo.falso": "se hace pasar por otra persona",
    "mod.motivo.direitos": "usa contenido sin permiso",
    "mod.motivo.spam": "spam o publicidad",
    "mod.motivo.outro": "contra las Reglas de la comunidad"
  });
})();
