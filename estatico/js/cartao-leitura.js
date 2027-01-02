/* Cartao da leitura — desenha a leitura em imagens 1080x1350 (4:5) com a
 * identidade do site, para compartilhar. Tudo acontece no navegador: o texto
 * nao passa por servidor nenhum.
 *
 * Texto curto cabe numa imagem, com letra maior; texto longo continua em
 * outras imagens numeradas, em vez de encolher ate ficar ilegivel.
 *
 * Uso: CartaoLeitura.gerar({ parte, referencia, titulo, refrao, paragrafos,
 *                            celebracao, data, logo }) -> [HTMLCanvasElement]
 */

(function () {
  "use strict";

  const LARGURA = 1080;
  const ALTURA = 1350;
  const MARGEM = 84;
  const UTIL = LARGURA - 2 * MARGEM;
  const BASE_CORPO = ALTURA - 178; // onde o corpo termina e comeca o rodape

  const REGUA_PRIMEIRA = 350;  // linha dourada sob o cabecalho
  const REGUA_SEGUINTES = 252;

  const LETRA_MAXIMA = 54;
  const LETRA_LEGIVEL = 38; // abaixo disto, melhor abrir outra imagem
  const LETRA_MINIMA = 22;  // so para leituras enormes (ex.: a Paixao)
  const MAX_IMAGENS = 10;   // limite de arquivos do Chrome por compartilhamento

  // Sempre a paleta clara de estilos.css: a imagem sai igual para todos,
  // mesmo quando quem compartilha usa o modo escuro.
  const COR = {
    fundo: "#fdfaf4",
    borda: "#e4dac4",
    texto: "#241f1c",
    suave: "#5f574e",
    primaria: "#6d1f2b",
    ouro: "#a9852f",
    ouroTexto: "#83641b",
  };
  const SERIFA = '"EB Garamond", Georgia, "Times New Roman", serif';
  const SEM_SERIFA = '"Libre Franklin", -apple-system, "Segoe UI", Roboto, sans-serif';

  const SITE = "leonardo-beranger.github.io/catholic-day";

  /* O canvas nao espera a fonte da web: se ela ainda nao chegou, desenha com a
     reserva. Por isso sao pedidas assim que a leitura aparece na pagina. */
  function prepararFontes() {
    if (!document.fonts || !document.fonts.load) return;
    ["400 40px ", "italic 400 40px ", "600 40px "].forEach(function (f) {
      document.fonts.load(f + '"EB Garamond"', "aã—").catch(function () {});
    });
    ["400 28px ", "600 28px "].forEach(function (f) {
      document.fonts.load(f + '"Libre Franklin"', "aã—").catch(function () {});
    });
  }

  /* ------------------------------------------------------------ composicao */

  // "7trazemos" -> numero do versiculo (pequeno, elevado) + palavra.
  function pedacos(palavra) {
    return palavra
      .split(/(\d{1,3})(?=[A-Za-zÀ-ÿ«"“])/)
      .map(function (t, i) { return { t: t, sup: i % 2 === 1 }; })
      .filter(function (p) { return p.t; });
  }

  function fonteCorpo(letra, italico) {
    return (italico ? "italic " : "") + "400 " + letra + "px " + SERIFA;
  }

  function fonteVersiculo(letra) {
    return "600 " + Math.round(letra * 0.56) + "px " + SEM_SERIFA;
  }

  function quebrar(ctx, paragrafo, letra) {
    const linhas = [];
    let linha = [];
    let largura = 0;
    ctx.font = fonteCorpo(letra, paragrafo.refrao);
    const espaco = ctx.measureText(" ").width;

    paragrafo.texto.split(/\s+/).filter(Boolean).forEach(function (palavra) {
      const partes = pedacos(palavra);
      let w = 0;
      partes.forEach(function (p) {
        ctx.font = p.sup ? fonteVersiculo(letra) : fonteCorpo(letra, paragrafo.refrao);
        p.w = ctx.measureText(p.t).width + (p.sup ? letra * 0.08 : 0);
        w += p.w;
      });
      if (linha.length && largura + espaco + w > UTIL) {
        linhas.push(linha);
        linha = [];
        largura = 0;
      }
      largura += (linha.length ? espaco : 0) + w;
      linha.push(partes);
    });
    if (linha.length) linhas.push(linha);
    return linhas.map(function (palavras) {
      return { palavras: palavras, espaco: espaco, refrao: paragrafo.refrao };
    });
  }

  /* Distribui as linhas por paginas. Nao deixa a primeira linha de um
     paragrafo sozinha no pe da pagina, nem a ultima sozinha no topo. */
  function paginar(ctx, paragrafos, letra, topo1, topoN) {
    const passo = letra * 1.42;
    const folga = letra * 0.5;
    const paginas = [[]];
    let y = topo1;

    function abrir() {
      paginas.push([]);
      y = topoN;
    }

    paragrafos.forEach(function (paragrafo) {
      const linhas = quebrar(ctx, paragrafo, letra);
      linhas.forEach(function (linha, i) {
        const restam = linhas.length - i;
        const junto = (i === 0 && restam > 1) || (restam === 2 && i > 0) ? 2 : 1;
        const pagina = paginas[paginas.length - 1];
        if (pagina.length && y + passo * junto > BASE_CORPO) abrir();
        linha.y = y;
        paginas[paginas.length - 1].push(linha);
        y += passo;
      });
      y += folga;
    });
    return paginas;
  }

  /* Maior letra possivel sem aumentar o numero de imagens. */
  function compor(ctx, paragrafos, regua1, reguaN) {
    function tentar(letra) {
      // Linha de base da primeira linha: letra maior pede mais respiro.
      const recuo = 40 + letra * 0.85;
      return paginar(ctx, paragrafos, letra, regua1 + recuo, reguaN + recuo);
    }
    let base = LETRA_LEGIVEL;
    let paginas = tentar(base);
    while (paginas.length > MAX_IMAGENS && base > LETRA_MINIMA) {
      base -= 2;
      paginas = tentar(base);
    }
    for (let letra = LETRA_MAXIMA; letra > base; letra -= 1) {
      const t = tentar(letra);
      if (t.length === paginas.length) return { letra: letra, paginas: t };
    }
    return { letra: base, paginas: paginas };
  }

  /* --------------------------------------------------------------- desenho */

  // Escreve numa linha so, reduzindo a letra ate caber.
  function ajustar(ctx, texto, x, y, maximo, peso, tamanho, familia) {
    let t = tamanho;
    do {
      ctx.font = peso + " " + t + "px " + familia;
      t -= 1;
    } while (t > 16 && ctx.measureText(texto).width > maximo);
    ctx.fillText(texto, x, y);
  }

  function regua(ctx, y, cor) {
    ctx.fillStyle = cor;
    ctx.fillRect(MARGEM, y, UTIL, 2);
  }

  function cabecalho(ctx, d, primeira, numero, total) {
    const raio = 34;
    let x = MARGEM;
    if (d.logo && d.logo.complete && d.logo.naturalWidth) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(MARGEM + raio, 106, raio, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(d.logo, MARGEM, 106 - raio, raio * 2, raio * 2);
      ctx.restore();
      x += raio * 2 + 20;
    }
    ctx.fillStyle = COR.texto;
    ctx.font = "600 42px " + SERIFA;
    ctx.fillText("Catholic Day", x, 119);

    if (total > 1) {
      ctx.textAlign = "right";
      ctx.fillStyle = COR.suave;
      ctx.font = "600 26px " + SEM_SERIFA;
      ctx.fillText(numero + " de " + total, LARGURA - MARGEM, 115);
      ctx.textAlign = "left";
    }

    ctx.fillStyle = COR.primaria;
    if (!primeira) {
      ajustar(ctx, d.parte + (d.referencia ? " — " + d.referencia : ""),
        MARGEM, 222, UTIL, 600, 46, SERIFA);
      regua(ctx, REGUA_SEGUINTES, COR.ouro);
      return;
    }
    ajustar(ctx, d.referencia || d.parte, MARGEM, 262, UTIL, 600, 92, SERIFA);
    ctx.fillStyle = COR.suave;
    ajustar(ctx, d.titulo || d.parte, MARGEM, 316, UTIL, 400, 30, SEM_SERIFA);
    regua(ctx, REGUA_PRIMEIRA, COR.ouro);
  }

  function rodape(ctx, d) {
    regua(ctx, ALTURA - 148, COR.borda);
    ctx.fillStyle = COR.texto;
    ajustar(ctx, d.celebracao || d.data, MARGEM, ALTURA - 100, UTIL, 600, 27, SEM_SERIFA);
    ctx.fillStyle = COR.suave;
    ctx.font = "400 23px " + SEM_SERIFA;
    if (d.celebracao) ctx.fillText(d.data, MARGEM, ALTURA - 62);
    ctx.textAlign = "right";
    ctx.fillText(SITE, LARGURA - MARGEM, ALTURA - 62);
    ctx.textAlign = "left";
  }

  function corpo(ctx, linhas, letra) {
    linhas.forEach(function (linha) {
      let x = MARGEM;
      linha.palavras.forEach(function (partes) {
        partes.forEach(function (p) {
          ctx.font = p.sup ? fonteVersiculo(letra) : fonteCorpo(letra, linha.refrao);
          ctx.fillStyle = p.sup ? COR.ouroTexto : linha.refrao ? COR.primaria : COR.texto;
          ctx.fillText(p.t, x, linha.y - (p.sup ? letra * 0.3 : 0));
          x += p.w;
        });
        x += linha.espaco;
      });
    });
  }

  function gerar(d) {
    const medida = document.createElement("canvas").getContext("2d");
    const paragrafos = d.paragrafos.map(function (t) { return { texto: t, refrao: false }; });
    if (d.refrao) paragrafos.unshift({ texto: "R. " + d.refrao, refrao: true });

    const c = compor(medida, paragrafos, REGUA_PRIMEIRA, REGUA_SEGUINTES);
    return c.paginas.map(function (linhas, i) {
      const canvas = document.createElement("canvas");
      canvas.width = LARGURA;
      canvas.height = ALTURA;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = COR.fundo;
      ctx.fillRect(0, 0, LARGURA, ALTURA);
      cabecalho(ctx, d, i === 0, i + 1, c.paginas.length);
      corpo(ctx, linhas, c.letra);
      rodape(ctx, d);
      return canvas;
    });
  }

  window.CartaoLeitura = { gerar: gerar, prepararFontes: prepararFontes };
})();
