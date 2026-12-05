# Bots do uTalk por veículo

Cada carro da vitrine tem um bot no uTalk. O bot é disparado na conversa e manda as fotos, o texto do carro, o endereço e o áudio. Quem dispara o bot do carro é o bot **PRIMEIRO CONTATO**: quando a primeira mensagem do cliente é a frase do anúncio ("Olá! tenho interesse: <carro>"), ele inicia o bot daquele carro.

O app faz as duas partes pela ficha do veículo: **Publicação › Bot do uTalk › Preparar bot no uTalk**. A ficha mostra uma prévia e só grava depois da confirmação.

## Como funciona

1. Em **Configurações › Conexões › Bots do uTalk**, cole o link do editor de um bot que sirva de modelo, por exemplo `…/settings/bots/editor/<id>`. O app lê o modelo e confere os passos.
2. Na ficha, o app monta a prévia:
   - **Título**: nome comercial + ano, por exemplo "Volkswagen Saveiro 2022".
   - **Gatilho manual e etiqueta do carro**: modelo sem a marca + ano, por exemplo "Saveiro 2022". Os dois campos são editáveis.
   - **Fotos**: as fotos numeradas da pasta `FOTOS` (1.jpg, 2.jpg…), no máximo 10 (limite do uTalk por passo; as demais ficam de fora e a prévia avisa).
   - **Texto**: o bloco "MENSAGEM PARA O WHATSAPP" do DES.md.
   - **Frase no PRIMEIRO CONTATO**: o bloco "MENSAGEM PRONTA" do DES.md. É a mesma frase que o anúncio manda ao abrir a conversa.
3. Ao confirmar, o app:
   - cria a etiqueta do carro, ou reaproveita uma que tenha o mesmo nome, com o emoji e a cor da etiqueta de carro do modelo;
   - envia as fotos;
   - cria o bot **duplicando o modelo**, com os mesmos passos e posições;
   - **liga no PRIMEIRO CONTATO**: acrescenta um passo "Iniciar bot" que dispara o bot novo e põe a frase no passo Regex, **antes** da opção final `.*`, que pega qualquer outra mensagem.

   Ficam iguais ao modelo a saudação, as esperas, o endereço, o áudio e as etiquetas fixas (ex.: "1 CALL").

4. O registro fica na tabela `utalk_bots` do `soul.db`, um por veículo. A ficha mostra se o bot está ligado no PRIMEIRO CONTATO e oferece **Abrir no uTalk**. Quando a ligação falha ou foi desfeita, aparece **Ligar no PRIMEIRO CONTATO**.

## Carro vendido

Na mesma ficha, **Remover do uTalk (vendido)** mostra qual bot será apagado e pede confirmação. O app acha o bot pelo registro (bot criado pelo app) ou, para bots feitos à mão, pelo título ou gatilho do carro. Depois:

1. tira o bot do PRIMEIRO CONTATO: remove o passo "Iniciar bot" que o dispara e a frase do Regex que leva a esse passo (`PUT`);
2. apaga o bot (`DELETE bots/{id}/`);
3. esquece o registro em `utalk_bots`.

Nessa ordem o PRIMEIRO CONTATO nunca fica apontando para um bot apagado. A etiqueta e as fotos ficam no uTalk. Se o bot sair do PRIMEIRO CONTATO e o `DELETE` falhar, a mensagem diz isso e basta tentar de novo.

## Bloqueios

Fora a remoção do carro vendido, o app não apaga nada e não mexe nos outros passos dos bots. A criação é bloqueada em dois casos:

- **Nome repetido**: já existe um bot com o mesmo título ou gatilho. Mude o nome para continuar.
- **Bots apagados no PRIMEIRO CONTATO**: ele ainda dispara bots que não existem mais, e o editor do uTalk não salva o PRIMEIRO CONTATO assim. Remova esses passos à mão no editor.

## Login e API

O editor de bots usa uma **API interna** do uTalk, `https://app-utalk.umbler.com/internal-api/v1`. Ela não é documentada nem oficial.

- Ela **não aceita o token pessoal**: só o cookie de login. Por isso o app faz as chamadas pela sessão da aba **Atendimento**, o uTalk embutido (`persist:utalk`, `session.fetch` com `credentials: "include"`). Se aparecer "O uTalk não reconheceu o login", abra a aba Atendimento e entre no uTalk.
- A API pública (`/api/v1`, token Bearer) não tem endpoints de bot.

Chamadas usadas (`organizationId` = organização do login, de `GET members/me/`):

| Método | Caminho                               | Uso                                                             |
| ------ | ------------------------------------- | --------------------------------------------------------------- |
| GET    | `members/me/`                         | Organização do login                                            |
| GET    | `bots/{id}/?organizationId`           | Bot completo: `{ bot: { title, manualTriggers, steps[] … } }`   |
| GET    | `bots/?organizationId&Skip&Take`      | Lista de bots (`{ items }`, sem os passos)                      |
| GET    | `tags/?organizationId&Skip&Take`      | Etiquetas (`{ items: [{ id, name, emoji, color }] }`)           |
| POST   | `tags/`                               | `{ Name, Emoji, Color, Description, OrganizationId, GroupIds }` |
| POST   | `organization-files/`                 | Multipart: `File` + `OrganizationId`; devolve `{ id }`          |
| POST   | `bots/flowchart/`                     | Cria o bot (é o "Duplicar" do editor)                           |
| PUT    | `bots/flowchart/{id}/?organizationId` | Salva o bot inteiro (usado no PRIMEIRO CONTATO)                 |
| DELETE | `bots/{id}/?organizationId`           | Apaga o bot (sem corpo; devolve o bot apagado)                  |

### Formato do bot

A leitura devolve chaves em camelCase. Cada passo tem `_t` (o tipo), `id`, `nextStepId` e `position`. A gravação usa as mesmas chaves em **PascalCase**, sem `createdAtUTC`, e com o tipo do passo prefixado por `Create`, por exemplo `SendMessageActionModel` → `CreateSendMessageActionModel`. Tipos aninhados não mudam, por exemplo `WaitingActionFixedIntervalModel`.

- **Criar (POST)**: `{ Steps, ChannelIds, Trigger: "ChatCreated", OrganizationId, Title, Order, Final: false, GroupIds, SnapshotTitle: null }`.
- **Salvar (PUT)**: `{ UpdateManualStartReferences: false, ChannelIds, Trigger: "ChatCreated", Title, Order, Final, Active, GroupIds, SnapshotTitle: null, Steps }`, sempre com **todos** os passos. A leitura devolve `channels` como `{ id }`; a gravação manda só os ids.

O bot duplicado mantém os ids dos passos do modelo. Por isso o início (gatilho manual) do bot novo tem o mesmo id do início do modelo.

O app acha os passos do bot modelo seguindo a cadeia `nextStepId` (`shared/utalk-bot.ts`, `localizarPassos`):

- **Início**: `FlowchartBotManualStartedEventModel`. O `triggerName` dele é o gatilho manual.
- **Etiquetas**: o primeiro `TagActionModel` com `option: "Add"`. A etiqueta do carro é a que tem o nome do gatilho do modelo.
- **Fotos**: o primeiro `SendMessageActionModel` com arquivos antes do texto.
- **Texto**: o `SendMessageActionModel` cuja mensagem tem "VALOR:".

### PRIMEIRO CONTATO

O app acha o bot pelo título "PRIMEIRO CONTATO".

- O `FlowchartBotChatStartedEventModel` segue para um `RegexStepModel`. Cada item de `options` tem a forma `{ target: "Content", pattern, stepId }`. O último item é o resto: `pattern: ".*"`.
- Cada carro tem um `StartManualEntryActionModel` com estes campos: `{ botId, manualEventId: <id do início do bot do carro>, initialData: {}, schedule: null, nextStepId: null, channelId: null, parallel: false }`.
- O padrão gravado segue o editor atual: `(?s)` + a frase, com os caracteres especiais de regex escapados.
- Os ids (passos, bots, etiquetas, arquivos) são ObjectIds do MongoDB em base64url (16 caracteres; os 4 primeiros bytes são a data de criação). O app gera o id do passo novo nesse formato; texto aleatório é recusado pelo servidor com erro 400 (`$.Steps[n].Options[m].StepId`).

Se o uTalk mudar o formato, a prévia mostra um erro "… mudou: …". Ajuste `shared/utalk-bot.ts` e as fixtures fictícias `apps/desktop/tests/fixtures/utalk-bot-modelo.json` e `utalk-primeiro-contato.json`.

## Código

- `shared/utalk-bot.ts`: regras puras (nomes, passos, corpo de criação, ligação e remoção da ligação).
- `main/crm/utalk-bots.ts`: chamadas e orquestração, com o `fetch` injetado.
- `main/ipc/commands.ts`: comandos `utalk_bot_*` e a sessão `persist:utalk`.
- `renderer/src/pages/vehicle/publication/UtalkBot.tsx` (cartão da ficha) e `pages/settings/ConnectionsSettings.tsx` (link do modelo).
- Testes: `apps/desktop/tests/utalk-bot.test.ts` e `utalk-bots.test.ts`.
