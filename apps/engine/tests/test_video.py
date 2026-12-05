"""Tratamento das palavras transcritas antes de virarem legenda (apps/engine/video/render.py)."""

import shutil
import subprocess
import sys
import unittest
import tempfile
from pathlib import Path
from unittest import mock

VIDEO = Path(__file__).resolve().parents[1] / "video"
sys.path.insert(0, str(VIDEO))
import render  # noqa: E402


def palavras(*textos):
    return [{"w": t, "s": i * 0.5, "e": i * 0.5 + 0.4} for i, t in enumerate(textos)]


def texto(ws):
    return " ".join(w["w"] for w in ws)


class TestVigiaRender(unittest.TestCase):
    def executar(self, programa, limite):
        popen = subprocess.Popen

        def abrir(cmd, *args, **kwargs):
            if cmd[0] == sys.executable:
                cmd = [cmd[0], *cmd[4:]]  # remove opções exclusivas do FFmpeg
            return popen(cmd, *args, **kwargs)

        with mock.patch.object(render.subprocess, "Popen", side_effect=abrir), mock.patch.object(render, "log"):
            render.run_ffmpeg([sys.executable, "-u", "-c", programa], 10, 40, 98, "Teste", limite_sem_avanco=limite)

    def test_interrompe_processo_travado_mesmo_com_progresso_repetido(self):
        with self.assertRaisesRegex(RuntimeError, "sem avanço"):
            self.executar("import time\nwhile True:\n print('out_time_us=0', flush=True)\n time.sleep(.1)", 0.3)

    def test_avanco_real_renova_o_prazo(self):
        self.executar(
            "import time\nfor i in range(8):\n print(f'out_time_us={i * 100000}', flush=True)\n time.sleep(.2)", 1
        )

    def test_preserva_detalhe_de_erro_do_ffmpeg(self):
        with self.assertRaisesRegex(RuntimeError, "falha simulada"):
            self.executar("import sys; print('falha simulada', file=sys.stderr); sys.exit(1)", 10)


class TestFixWords(unittest.TestCase):
    def test_junta_decimal_separado_pelo_whisper(self):
        r = render.fix_words(palavras("Fiesta", "1", ".6", "manual"), "FORD FIESTA", [])
        self.assertEqual(texto(r), "Fiesta 1.6 manual")

    def test_junta_decimal_com_pontuacao_no_fim(self):
        r = render.fix_words(palavras("câmbio", "1", ".6,", "flex"), "FORD FIESTA", [])
        self.assertEqual(texto(r), "câmbio 1.6, flex")

    def test_junta_pontuacao_solta(self):
        r = render.fix_words(palavras("aprovado", "100", "%", "na", "cautelar"), "FORD FIESTA", [])
        self.assertEqual(texto(r), "aprovado 100% na cautelar")

    def test_nao_junta_numeros_separados(self):
        r = render.fix_words(palavras("são", "2", "16", "polegadas"), "FORD FIESTA", [])
        self.assertEqual(texto(r), "são 2 16 polegadas")

    def test_corrige_nome_do_veiculo_parecido(self):
        # Usa a grafia digitada na tarja (maiúscula); a legenda do vídeo é toda em maiúsculas.
        r = render.fix_words(palavras("Chevrolet", "Onyx", "2020"), "CHEVROLET ONIX", [])
        self.assertEqual(texto(r), "Chevrolet ONIX 2020")

    def test_aplica_lista_de_correcoes(self):
        r = render.fix_words(palavras("sou", "cars", "carros"), "FORD FIESTA", [("sou cars", "Soul Cars")])
        self.assertEqual(texto(r), "Soul Cars carros")

    def test_tempos_se_mantem_apos_juntar(self):
        r = render.fix_words(palavras("1", ".6"), "FORD FIESTA", [])
        self.assertEqual((r[0]["s"], r[0]["e"]), (0.0, 0.9))


class TestAssets(unittest.TestCase):
    def test_localiza_video_em_todas_as_pastas_sem_reutilizar_final(self):
        for subpasta in ("PROJETO", "VIDEO", ""):
            with tempfile.TemporaryDirectory() as pasta:
                root = Path(pasta)
                origem = root / subpasta
                origem.mkdir(exist_ok=True)
                video = origem / "bruto.MOV"
                video.write_bytes(b"video")
                (root / "VIDEO_MODELO.mp4").write_bytes(b"final")
                self.assertEqual(render.localizar_video(root), video)
                (origem / "outro.mp4").write_bytes(b"outro")
                with self.assertRaisesRegex(RuntimeError, "encontrei 2"):
                    render.localizar_video(root)

    def test_arquivos_empacotados_existem(self):
        for nome in (
            "render.py",
            "transcribe.py",
            "corrections.txt",
            "assets/soul-logo.jpg",
            "assets/Lato-Black.ttf",
            "assets/Lato-OFL.txt",
        ):
            self.assertTrue((VIDEO / nome).is_file(), nome)

    def test_fonte_encontrada(self):
        self.assertTrue(render.FONT.is_file())


TEM_FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def codec_video(arquivo: Path) -> str:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name",
         "-of", "csv=p=0", str(arquivo)],
        capture_output=True,
        text=True,
    )
    return r.stdout.strip()


class TestEncodeUnico(unittest.TestCase):
    def test_taxa_cheia_ate_o_arquivo_encostar_no_teto(self):
        self.assertEqual(render.taxa_video(60), render.TAXA_MAXIMA)
        self.assertEqual(render.taxa_video(80), render.TAXA_MAXIMA)
        self.assertEqual(render.taxa_video(0), render.TAXA_MAXIMA)

    def test_video_longo_reduz_a_taxa_para_caber_no_mercado_livre(self):
        for segundos in (110, 120, 180):
            taxa = render.taxa_video(segundos)
            self.assertLess(taxa, render.TAXA_MAXIMA)
            bytes_previstos = (taxa + render.TAXA_AUDIO) * segundos / 8
            self.assertLessEqual(bytes_previstos, render.TETO_ARQUIVO)
            self.assertLess(render.TETO_ARQUIVO, 280_000_000)

    def test_argumentos_dos_codificadores(self):
        qsv = render.args_codificador("h264_qsv", 20_000_000)
        x264 = render.args_codificador("libx264", 20_000_000)
        self.assertEqual(qsv[:2], ["-c:v", "h264_qsv"])
        self.assertNotIn("-preset", qsv)
        self.assertEqual(x264[:4], ["-c:v", "libx264", "-preset", "medium"])
        for args in (qsv, x264):
            self.assertEqual(args[args.index("-profile:v") + 1], "high")
            self.assertEqual(args[args.index("-b:v") + 1], "20000000")
            self.assertEqual(args[args.index("-maxrate") + 1], "25000000")

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "ffmpeg não encontrado")
    def test_x264_de_reserva_gera_h264(self):
        with tempfile.TemporaryDirectory() as pasta:
            saida = Path(pasta) / "saida.mp4"
            subprocess.run(
                ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi",
                 "-i", "testsrc2=s=270x480:r=30:d=1", *render.args_codificador("libx264", 2_000_000),
                 "-pix_fmt", "yuv420p", str(saida)],
                check=True,
            )
            self.assertEqual(codec_video(saida), "h264")


class TestTrilha(unittest.TestCase):
    def test_ordem_de_busca_veiculo_depois_embutida_depois_dados(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.dict("os.environ", {"SOUL_DATA_DIR": d}):
            dados = Path(d)
            assets = dados / "veiculo" / "ASSETS"
            assets.mkdir(parents=True)
            engine = dados / "engine"
            with mock.patch.object(render, "ENGINE", engine):
                self.assertIsNone(render.localizar_trilha(assets))
                (dados / "trilha").mkdir()
                do_usuario = dados / "trilha" / "TRILHA.flac"
                do_usuario.write_bytes(b"usuario")
                self.assertEqual(render.localizar_trilha(assets), do_usuario)
                (engine / "assets").mkdir(parents=True)
                embutida = engine / "assets" / "TRILHA.mp3"
                embutida.write_bytes(b"app")
                self.assertEqual(render.localizar_trilha(assets), embutida)
                do_veiculo = assets / "TRILHA.wav"
                do_veiculo.write_bytes(b"veiculo")
                self.assertEqual(render.localizar_trilha(assets), do_veiculo)

    def test_sem_variavel_de_dados_nao_quebra(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.dict("os.environ", {}, clear=False):
            import os

            os.environ.pop("SOUL_DATA_DIR", None)
            with mock.patch.object(render, "ENGINE", Path(d)):
                self.assertIsNone(render.localizar_trilha(Path(d) / "ASSETS"))

    def test_app_traz_trilha_festival(self):
        self.assertTrue((render.ENGINE / "assets" / "TRILHA.mp3").is_file())


class TestRunFfmpeg(unittest.TestCase):
    @unittest.skipUnless(TEM_FFMPEG, "ffmpeg não encontrado")
    def test_nao_deixa_pipes_abertos(self):
        import gc
        import warnings

        cmd = ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "anullsrc", "-t", "0.2", "-f", "null", "-"]
        with warnings.catch_warnings(record=True) as avisos:
            warnings.simplefilter("always")
            render.run_ffmpeg(cmd, 0.2, 0, 100, "teste")
            gc.collect()
        recursos = [a for a in avisos if issubclass(a.category, ResourceWarning)]
        self.assertEqual(recursos, [])

    @unittest.skipUnless(TEM_FFMPEG, "ffmpeg não encontrado")
    def test_erro_do_ffmpeg_continua_subindo(self):
        with self.assertRaises(RuntimeError):
            render.run_ffmpeg(["ffmpeg", "-v", "error", "-i", "nao-existe.mp4", "-f", "null", "-"], 1, 0, 100, "x")


if __name__ == "__main__":
    unittest.main()
