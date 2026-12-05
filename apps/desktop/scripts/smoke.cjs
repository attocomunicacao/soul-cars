// Executado pelo Electron real, com banco e estoque temporários.
// Sem tela de carregamento: o teste espera uma única janela principal.
process.env.SOUL_SEM_SPLASH = "1";
const { app, nativeImage, session } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
fs.mkdirSync(path.resolve(__dirname, "../.tmp"), { recursive: true });
const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "soul-smoke-"));
app.setPath("userData", raiz);
fs.writeFileSync(
  path.join(raiz, "config.json"),
  JSON.stringify({
    raizDados: raiz,
    pastaMotor: path.resolve(__dirname, "../../engine"),
  }),
);
// Um banco válido vazio evita importar dados pessoais do Studio durante o teste.
const { DatabaseSync } = require("node:sqlite");
new DatabaseSync(path.join(raiz, "soul.db")).close();
fs.mkdirSync(path.join(raiz, "ESTOQUE", "123_FORD_FIESTA_ABC1D23"), {
  recursive: true,
});
fs.writeFileSync(
  path.join(raiz, "ESTOQUE", "123_FORD_FIESTA_ABC1D23", "INFO.md"),
  "| **Marca / modelo** | FORD FIESTA |\n| **Placa** | ABC1D23 |",
);
const carroTeste = path.join(raiz, "ESTOQUE", "123_FORD_FIESTA_ABC1D23");
fs.mkdirSync(path.join(carroTeste, "FOTOS"));
const pngTeste = nativeImage
  .createFromBitmap(Buffer.alloc(32 * 32 * 4, 255), { width: 32, height: 32 })
  .toPNG();
fs.writeFileSync(path.join(carroTeste, "FOTOS", "frente.png"), pngTeste);
fs.writeFileSync(path.join(carroTeste, "FOTOS", "lateral.png"), pngTeste);
fs.writeFileSync(path.join(carroTeste, "CRLV.pdf"), "%PDF teste");
// CSV do BNDV de mentira: um carro em estoque, com a pasta e as fotos acima (estoque atual).
fs.mkdirSync(path.join(raiz, "dados"), { recursive: true });
fs.writeFileSync(
  path.join(raiz, "dados", "bndv_veiculos.csv"),
  "\uFEFFidVehicle;vehicleNumber;plate;vin;envelopeNumber;brand;model;dateRegister;purchasePrice;salePrice;consigned;blocked;active;status;buyer\n" +
    '"123";"1";"ABC1D23";"9BWZZZ";"";"Ford";"Fiesta";"2026-10-01T10:00:00";"30000";"45900";"0";"false";"true";"DISPONÍVEL ESTOQUE";"Teste"',
);
const timeout = setTimeout(() => {
  console.error("SMOKE: tempo excedido");
  app.exit(1);
}, 300000);
app.on("browser-window-created", (_e, w) => {
  w.webContents.setBackgroundThrottling(false);
  w.on("show", () => w.hide());
  w.webContents.once("did-finish-load", async () => {
    try {
      await new Promise((r) => setTimeout(r, 1500));
      const r = await w.webContents.executeJavaScript(`(async()=>{
        if(!window.soul)throw Error('Ponte preload ausente');
        const esperar=async(condicao,mensagem)=>{for(let i=0;i<80;i++){if(condicao())return;await new Promise(r=>setTimeout(r,100));}throw Error(mensagem);};
        const noEstoque=()=>document.querySelector('aside button.selected')?.textContent.includes('Estoque')&&!!document.querySelector('.metric-link')&&!!document.querySelector('table');
        await esperar(noEstoque,'Página inicial do Estoque não carregou');
        const novoId=await window.soul.invocar('db_veiculo_criar',{veiculo:{nome:'SMOKE'}});
        const veiculo=await window.soul.invocar('db_veiculo_obter',{id:novoId});
        if(veiculo?.nome!=='SMOKE')throw Error('SQLite/IPC falhou');
        const livre=await window.soul.invocar('sql_execute',{sql:'DELETE FROM veiculos'}).then(()=>true,()=>false);
        if(livre)throw Error('SQL livre ainda está disponível');
        const manutencao=await window.soul.invocar('db_manutencao');
        if(!manutencao.ok||!manutencao.backup)throw Error('Backup do banco falhou');
        const cartoes=await window.soul.invocar('estoque_vitrine');
        if(cartoes.length!==1||cartoes[0].placa!=='ABC1D23'||cartoes[0].tabela!==45900||!cartoes[0].foto)throw Error('Vitrine do estoque atual incorreta: '+JSON.stringify(cartoes).slice(0,200));
        document.querySelector('.metric-link').click();
        for(let i=0;i<30&&!document.querySelector('.vitrine-cartao');i++)await new Promise(r=>setTimeout(r,100));
        const cartao=document.querySelector('.vitrine-cartao');
        if(!cartao||!cartao.querySelector('img')||!cartao.textContent.includes('Ford')||!cartao.textContent.includes('45.900'))throw Error('Página do estoque atual não abriu o cartão do veículo');
        [...document.querySelectorAll('nav button')].find(b=>b.textContent==='Lista').click();
        await new Promise(r=>setTimeout(r,200));
        const motor=await window.soul.invocar('engine_call',{method:'ping'});
        if(!motor.python)throw Error('Motor Python não respondeu');
        const relatorioBotao=[...document.querySelectorAll('nav button')].find(b=>b.textContent.includes('Relatório completo'));
        relatorioBotao.click(); await new Promise(r=>setTimeout(r,400));
        const relatorioFrame=document.querySelector('iframe.relatorio-completo');
        if(!relatorioFrame || !relatorioFrame.srcdoc.includes('<html'))throw Error('Relatório interno não carregou');
        for(let i=0;i<40&&!relatorioFrame.style.height;i++)await new Promise(r=>setTimeout(r,150));
        if(!relatorioFrame.style.height)throw Error('O relatório ficou sem altura definida (segunda barra de rolagem)');
        const botaoPdf=[...document.querySelectorAll('button')].find(b=>b.textContent==='Exportar PDF'||b.textContent==='Gerando PDF…');if(!botaoPdf)throw Error('Falta o botão Exportar PDF no relatório completo');
        const botao=[...document.querySelectorAll('aside button')].find(b=>b.textContent.includes('Estoque'));botao.click();
        await new Promise(r=>setTimeout(r,100));
        await esperar(noEstoque,'Volta à lista do Estoque falhou');
        const abrir=[...document.querySelectorAll('td button')][0];if(!abrir)throw Error('Importação das pastas falhou');abrir.click();
        await new Promise(r=>setTimeout(r,100));
        await new Promise(r=>setTimeout(r,500));
        const anexar=[...document.querySelectorAll('button')].find(b=>b.textContent==='Anexar documento');
        if(!anexar || anexar.disabled)throw Error('Botão anexar documento indisponível');
        [...document.querySelectorAll('nav button')].find(b=>b.textContent==='Produção').click();
        await new Promise(r=>setTimeout(r,500));
        const painel=document.querySelector('.foto-painel');
        if(painel?.querySelectorAll('article').length!==2)throw Error('Painel de fotos ausente');
        painel.querySelector('article button[aria-label*="depois"]').click();
        await new Promise(r=>setTimeout(r,100));
        [...document.querySelectorAll('button')].find(b=>b.textContent==='Renomear pela ordem do painel').click();
        await new Promise(r=>setTimeout(r,400));
        if(!document.querySelector('.foto-painel')?.textContent.includes('1.png'))throw Error('Renomeação pelo painel falhou');
        const ficha=[...document.querySelectorAll('nav button')].find(b=>b.textContent==='Ficha');ficha.click();
        await new Promise(r=>setTimeout(r,100));
        const ano=[...document.querySelectorAll('label')].find(l=>l.textContent.trim()==='Ano')?.querySelector('input');
        if(!ano)throw Error('Campo Ano ausente na ficha');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(ano,'2016');
        ano.dispatchEvent(new Event('input',{bubbles:true}));
        await new Promise(r=>setTimeout(r,100));
        window.confirm=()=>true;const gerarDes=[...document.querySelectorAll('button')].find(b=>b.textContent==='Gerar e salvar DES.md');gerarDes.click();
        // Espera o salvamento terminar (aviso "Concluído." e botão liberado) em vez de um tempo fixo: o CI pode ser lento.
        await new Promise(r=>setTimeout(r,100));
        await esperar(()=>!gerarDes.disabled&&document.body.textContent.includes('Concluído.'),'DES.md não foi salvo');
        [...document.querySelectorAll('nav button')].find(b=>b.textContent==='Publicação').click();
        const botaoCopiar=()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Copiar');
        await esperar(botaoCopiar,'Blocos de publicação ausentes');
        botaoCopiar().click();
        await new Promise(r=>setTimeout(r,200));
        if(!document.querySelector('button.copiado')?.textContent.includes('Copiado'))throw Error('Confirmação de cópia ausente');
        const criativos=[...document.querySelectorAll('nav button')].find(b=>b.textContent==='Criativos');criativos.click();
        await new Promise(r=>setTimeout(r,2500));
        const frame=document.querySelector('iframe');if(!frame?.contentDocument?.querySelector('#app') && !frame?.contentDocument?.querySelector('[data-layout]'))throw Error('Editor não carregou');
        if(frame.contentDocument.querySelector('#editor-form').elements.namedItem('titulo').value!=='FORD FIESTA 2016')throw Error('Ficha não chegou ao editor');
        const form=frame.contentDocument.querySelector('#editor-form');
        for(const [key,value] of Object.entries({titulo:'FORD FIESTA 2016',subtitulo:'S 1.5','terceiro-titulo':'MANUAL',valor:'45.900',ano:'2016',km:'84.000',fuel:'Flex'})) {
          const input=form.elements.namedItem(key);if(!input)continue;input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
        }
        const canvas=document.createElement('canvas');canvas.width=400;canvas.height=200;const ctx=canvas.getContext('2d');ctx.fillStyle='#686868';ctx.fillRect(30,40,340,100);ctx.fillStyle='#202020';ctx.beginPath();ctx.arc(100,145,30,0,Math.PI*2);ctx.arc(300,145,30,0,Math.PI*2);ctx.fill();
        const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
        const foto=new File([blob],'foto-teste.png',{type:'image/png'});
        frame.contentWindow.postMessage({type:'soul:photos',photos:[{slot:'main',file:foto}]},'*');
        await new Promise(r=>setTimeout(r,1000));
        frame.contentDocument.querySelector('#export-resolution').value='1';
        frame.contentDocument.querySelector('#export-button').click();
        const {estoque}=await window.soul.invocar('caminhos_app');
        const saved=await window.soul.invocar('criativo_salvar',{}, {'x-pasta':encodeURIComponent('FIESTA 2016'),'x-nome':encodeURIComponent('ARTE TESTE.png'),'x-destino':encodeURIComponent(estoque+'/123_FORD_FIESTA_ABC1D23')},new Uint8Array([1,2,3]));
        if(!saved.endsWith('ARTE TESTE.png'))throw Error('Nome da exportação não decodificado');
        let artes=[];
        for(let i=0;i<40;i++){
          const status=await window.soul.invocar('producao_status',{pasta:estoque+'/123_FORD_FIESTA_ABC1D23'});
          artes=status.criativos.filter(n=>n!=='ARTE TESTE.png');
          if(artes.length)break;
          await new Promise(r=>setTimeout(r,500));
        }
        if(!artes.length)throw Error('Exportação PNG falhou: '+frame.contentDocument.querySelector('#status').textContent);
        const faixa=document.createElement('canvas');faixa.width=1080;faixa.height=598;const fctx=faixa.getContext('2d');fctx.fillStyle='#f5f5f5';fctx.fillRect(0,0,1080,598);fctx.fillStyle='#555';fctx.fillRect(300,250,480,220);
        const estudio=new File([await new Promise(r=>faixa.toBlob(r,'image/png'))],'estudio.png',{type:'image/png'});
        frame.contentWindow.postMessage({type:'soul:vitrine-photos',photos:[1,2,4].map(numero=>({numero,file:foto,estudio,avisos:numero===2?['vista diferente da esperada']:[],bloqueia:false}))},'*');
        for(let i=0;i<40;i++){
          try{frame.contentWindow.Layout6.validateCarousel();break;}catch{await new Promise(r=>setTimeout(r,100));}
        }
        await frame.contentWindow.Layout6.ready();
        const pecaPronta=frame.contentDocument.querySelector('.v-estudio');
        const sombra=frame.contentDocument.querySelector('.v-shadow');
        if(pecaPronta.hidden||!sombra.hidden||!frame.contentDocument.querySelector('.v-photo').classList.contains('v-pronta'))throw Error('Com a peça do estúdio, o carrossel deve mostrá-la no lugar do recorte com sombra sintética');
        if(!frame.contentDocument.querySelector('.v-carousel-avisos').textContent.includes('Foto 2'))throw Error('Os avisos do estúdio não aparecem no carrossel');
        frame.contentDocument.querySelector('#export-resolution').value='2';
        frame.contentWindow.postMessage({type:'soul:instagram-export'},'*');
        let pacote=[];
        for(let i=0;i<600;i++){
          const status=await window.soul.invocar('producao_status',{pasta:estoque+'/123_FORD_FIESTA_ABC1D23'});
          pacote=status.criativos.filter(n=>/-(carrossel-[123]|trafego-pago)\\.png$/.test(n));
          if(pacote.length===4)break;
          await new Promise(r=>setTimeout(r,500));
        }
        if(pacote.length!==4)throw Error('Exportação do pacote de criativos falhou: '+frame.contentDocument.querySelector('#status').textContent);
        // Stories (03 · Disponível e 04 · Vendido): três fotos fictícias e um PNG de cada peça.
        const fundoStories=document.createElement('canvas');fundoStories.width=1200;fundoStories.height=800;const sctx=fundoStories.getContext('2d');sctx.fillStyle='#2f4a2a';sctx.fillRect(0,0,1200,400);sctx.fillStyle='#999';sctx.fillRect(0,400,1200,400);
        const fotoStories=new File([await new Promise(r=>fundoStories.toBlob(r,'image/jpeg',0.9))],'1.jpg',{type:'image/jpeg'});
        frame.contentWindow.postMessage({type:'soul:story-photos',photos:[1,2,6].map(numero=>({numero,file:fotoStories})),faltam:[]},'*');
        await new Promise(r=>setTimeout(r,800));
        frame.contentDocument.querySelector('#export-resolution').value='1';
        for(const [numero,sufixo] of [[7,'-stories-disponivel.png'],[8,'-stories-vendido.png']]){
          frame.contentDocument.querySelector('#tab-layout'+numero).click();
          frame.contentDocument.querySelector('#export-button').click();
          let achou=false;
          for(let i=0;i<120&&!achou;i++){
            const status=await window.soul.invocar('producao_status',{pasta:estoque+'/123_FORD_FIESTA_ABC1D23'});
            achou=status.criativos.some(n=>n.endsWith(sufixo));
            if(!achou)await new Promise(r=>setTimeout(r,250));
          }
          if(!achou)throw Error('Exportação dos Stories falhou ('+sufixo+'): '+frame.contentDocument.querySelector('#status').textContent);
        }
        // Atualizar criativo: volta à ordem padrão (2 · 1 · 6) e pede a lista da pasta de novo.
        const campoStories=(n)=>frame.contentDocument.querySelector('[name="'+n+'"]');
        if(!frame.contentDocument.querySelector('.s-atualizar').getClientRects().length)throw Error('Botão Atualizar criativo invisível na aba Stories');campoStories('s-foto-1').value='5';
        frame.contentDocument.querySelector('.s-atualizar').click();
        await new Promise(r=>setTimeout(r,500));
        if(['s-foto-1','s-foto-2','s-foto-3'].map(n=>campoStories(n).value).join()!=='2,1,6')throw Error('Atualizar criativo não voltou à ordem padrão dos Stories');
        if(!document.body.textContent.includes('Stories atualizados'))throw Error('O app não respondeu ao Atualizar criativo dos Stories');
        frame.contentDocument.querySelector('#tab-layout4').click();
        const voltar=[...frame.contentDocument.querySelectorAll('button')].find(b=>b.textContent.trim()==='← Voltar aos dados');
        if(!voltar)throw Error('Botão Voltar aos dados ausente no editor de criativos');
        voltar.click();
        for(let i=0;i<30&&!document.querySelector('textarea.markdown');i++)await new Promise(r=>setTimeout(r,100));
        if(!document.querySelector('textarea.markdown')||document.querySelector('.editor iframe'))throw Error('Retorno do editor à ficha falhou');
        return {pagina:document.querySelector('aside button.selected').textContent.trim(),sqlite:true,relatorioInterno:true,painelFotos:true,copia:true,editor:true,retornoFicha:true,pacoteDeCriativos:true,stories:true,estudio3D:true,motor:motor.python,exportacao:saved,png:estoque+'/123_FORD_FIESTA_ABC1D23/CRIATIVO/'+artes[0],png3D:estoque+'/123_FORD_FIESTA_ABC1D23/CRIATIVO/'+pacote.find(n=>n.endsWith('-carrossel-1.png')),versoes:window.soul.versoes};
      })()`);
      // CRM embutido: uma vista na janela principal, na sessão do uTalk (persist:utalk), sem preload.
      await w.webContents.executeJavaScript(
        "window.soul.invocar('embutida_mostrar',{id:'crm',x:240,y:0,largura:600,altura:400})",
      );
      const vista = w.contentView.children[0];
      if (
        !vista ||
        vista.webContents.session !== session.fromPartition("persist:utalk")
      )
        throw new Error("O CRM embutido não usa a sessão do uTalk.");
      r.crmEmbutido = true;
      await w.webContents.executeJavaScript(
        "window.soul.invocar('embutida_esconder')",
      );
      console.log("SMOKE OK " + JSON.stringify(r));
      const png = fs.readFileSync(r.png);
      if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
        throw new Error("Arquivo exportado não é PNG.");
      const carrossel = nativeImage.createFromPath(r.png3D);
      const tamanho = carrossel.getSize();
      if (tamanho.width !== 2160 || tamanho.height !== 2880)
        throw new Error("O carrossel 3D não saiu em alta resolução.");
      // A foto sintética é cinza; laranja na faixa da foto revelaria que os
      // pontos ou as linhas do molde de conferência vazaram para o PNG.
      const pixels = carrossel.toBitmap();
      for (let y = 1256; y < 2452; y += 2) {
        for (let x = 2; x < 2158; x += 2) {
          const i = (y * 2160 + x) * 4;
          const [b, g, vermelho] = pixels.subarray(i, i + 3);
          if (vermelho > 140 && g < 180 && vermelho - g > 35 && g - b > 25)
            throw new Error(
              "O molde de conferência apareceu no PNG exportado.",
            );
        }
      }
      fs.writeFileSync(
        path.resolve(__dirname, "../.tmp/smoke.json"),
        JSON.stringify(r, null, 2),
      );
      fs.rmSync(path.resolve(__dirname, "../.tmp/smoke-error.txt"), {
        force: true,
      });
      clearTimeout(timeout);
      app.exit(0);
    } catch (e) {
      console.error(e);
      fs.writeFileSync(
        path.resolve(__dirname, "../.tmp/smoke-error.txt"),
        String(e),
      );
      clearTimeout(timeout);
      app.exit(1);
    }
  });
});
import("../out/main/index.js");
