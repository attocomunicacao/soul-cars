/**
 * Cópia e movimentação de arquivos da sincronização com o Drive.
 *
 * A cópia vai para `<destino>.parcial` e só então assume o nome final, para um cancelamento ou
 * queda nunca deixar um arquivo cortado. Sem `electron`.
 */
import fs from "node:fs";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

/** O antivírus ou o Explorador podem segurar o arquivo por instantes. */
async function renomear(origem: string, destino: string) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      await fs.promises.rename(origem, destino);
      return;
    } catch (erro) {
      const codigo = (erro as NodeJS.ErrnoException).code ?? "";
      if (!["EBUSY", "EPERM", "EACCES"].includes(codigo) || tentativa >= 5)
        throw erro;
      await new Promise((r) => setTimeout(r, 50 * tentativa));
    }
  }
}

/** Move sem apagar: usado para guardar versões antigas e removidas. */
export async function mover(origem: string, destino: string) {
  await fs.promises.mkdir(path.dirname(destino), { recursive: true });
  await renomear(origem, destino);
}

/**
 * Copia `origem` para `destino`, mantendo a data de modificação.
 * `antesDePublicar` roda com a cópia já pronta (ex.: guardar a versão que vai ser substituída).
 */
export async function copiarArquivo(
  origem: string,
  destino: string,
  opcoes: {
    sinal?: AbortSignal | undefined;
    aoCopiar?: (bytes: number) => void;
    antesDePublicar?: () => Promise<void>;
  } = {},
) {
  const antes = await fs.promises.stat(origem);
  await fs.promises.mkdir(path.dirname(destino), { recursive: true });
  const parcial = destino + ".parcial";
  const contador = new Transform({
    transform(pedaco: Buffer, _codificacao, pronto) {
      opcoes.aoCopiar?.(pedaco.length);
      pronto(null, pedaco);
    },
  });
  try {
    await pipeline(
      fs.createReadStream(origem, { highWaterMark: 1 << 20 }),
      contador,
      fs.createWriteStream(parcial),
      { signal: opcoes.sinal },
    );
    if ((await fs.promises.stat(parcial)).size !== antes.size)
      throw new Error("O arquivo mudou durante a cópia; tente de novo.");
    await fs.promises.utimes(parcial, antes.atime, antes.mtime);
    await opcoes.antesDePublicar?.();
    await renomear(parcial, destino);
  } catch (erro) {
    await fs.promises.rm(parcial, { force: true });
    throw erro;
  }
}
