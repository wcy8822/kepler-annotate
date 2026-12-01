"""Native host 契约测试；只调用临时 fake codex，保留测试交接目录便于检查。"""
import base64
import concurrent.futures
import copy
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import unittest
import uuid
from unittest.mock import patch

sys.dont_write_bytecode = True
SOURCE = Path(__file__).resolve().parents[1]
EXTENSION = "abcdefghijklmnopabcdefghijklmnop"
THREAD = "00000000-0000-4000-8000-000000000001"
OTHER_THREAD = "00000000-0000-4000-8000-000000000002"
CAPABILITIES = {"taskContracts": [1, 2], "reviewTaskValidation": "structure_and_evidence",
                "sourceBindingValidation": False, "reviewExecution": False,
                "reviewPreviewLifecycle": "synthetic_fixture_only"}
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf1sAAAAASUVORK5CYII=")
DATA = "data:image/png;base64," + base64.b64encode(PNG).decode()


def payload():
    return {
        "op": "send", "threadId": THREAD,
        "batch": {"schemaVersion": 1, "batchId": "batch/../用户批次", "name": "第一批",
                  "nextId": 8, "annotations": [{"id": 7, "text": "原话保留：这里需要对齐",
                  "category": "视觉", "shot": "shots/007.png", "refs": ["refs/sample.png"]}]},
        "aiTasks": {"schemaVersion": 1, "batch": {"id": "batch/../用户批次"}, "tasks": [
            {"id": 7, "rawComment": "原话保留：这里需要对齐", "category": "视觉",
             "evidence": {"screenshot": "shots/007.png", "references": ["refs/sample.png"]}}]},
        "markdown": "# 浏览器批注\n\n原话保留：这里需要对齐\n",
        "assets": {"shots/007.png": DATA, "refs/sample.png": DATA}}


def frame(value):
    data = json.dumps(value, ensure_ascii=False).encode()
    return struct.pack("<I", len(data)) + data


def frames(raw):
    result = []
    while raw:
        if len(raw) < 4:
            raise AssertionError("响应头不完整")
        size = struct.unpack("<I", raw[:4])[0]
        if size > 1024 * 1024 or len(raw) < 4 + size:
            raise AssertionError("响应大小或协议无效")
        result.append(json.loads(raw[4:4 + size]))
        raw = raw[4 + size:]
    return result


class NativeHostTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.workspace = Path(tempfile.mkdtemp(prefix="kepler-native-tests-")).resolve()
        print("测试数据保留于：" + str(cls.workspace), flush=True)

    def setUp(self):
        self.assertTrue((SOURCE / "native-host.py").is_file(), "native-host.py 尚未实现")
        self.root = Path(tempfile.mkdtemp(dir=self.workspace))
        self.log = self.root / "fake-codex.jsonl"
        self.fake = self.root / "fake-codex"
        self.fake.write_text("#!" + sys.executable + "\n" + '''import json, os, sys, time
from pathlib import Path
args = sys.argv[1:]
with open(os.environ["FAKE_CODEX_LOG"], "a") as out:
    out.write(json.dumps(args, ensure_ascii=False) + "\\n")
mode = os.environ.get("FAKE_CODEX_MODE", "ok")
if mode == "slow": time.sleep(2)
if mode == "fail":
    print("fake queue rejected", file=sys.stderr)
    sys.exit(9)
if mode == "large-error":
    print("错误" * 600000, file=sys.stderr)
    sys.exit(9)
if mode == "signal": os.kill(os.getpid(), 15)
print("queued")
''')
        self.fake.chmod(0o700)
        self.env = patch.dict(os.environ, {"FAKE_CODEX_LOG": str(self.log), "FAKE_CODEX_MODE": "ok"})
        self.env.start()
        self.addCleanup(self.env.stop)
        spec = importlib.util.spec_from_file_location("kepler_native", SOURCE / "native-host.py")
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)
        self.config = {"codexPath": str(self.fake), "defaultThread": THREAD,
                       "dataRoot": str(self.root / "handoffs"),
                       "enableSyntheticReviewFixture": True}
        self.host = self.module.Host(self.config)

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()] if self.log.exists() else []

    def invoke(self, data):
        return self.host.handle(copy.deepcopy(data))


    def test_review_model_preflight_is_local_and_non_executing(self):
        config = {"kind": "openai-compatible-local",
                  "endpoint": "http://127.0.0.1:8080/v1/chat/completions",
                  "model": "example-model", "timeoutMs": 5000, "maxOutputTokens": 512}
        request = {"op": "review-model-prepare", "sourceHash": "a" * 64,
                   "annotation": {"text": "标题遮挡", "observed": "",
                                  "expected": "完整显示", "reproduction": ""}}
        self.assertEqual(self.invoke({"op": "review-model-info"})["status"], "disabled")
        self.host = self.module.Host(dict(self.config, reviewModel=config))
        info = self.invoke({"op": "review-model-info"})
        self.assertEqual(info["status"], "configured_unverified")
        self.assertFalse(info["networkEnabled"])
        self.assertTrue(info["requiresConsent"])
        self.assertEqual(self.invoke({"op": "info"})["capabilities"], CAPABILITIES)
        preview = self.invoke(request)
        self.assertTrue(preview["ok"], preview)
        body = json.loads(preview["body"])
        self.assertEqual(json.loads(body["messages"][1]["content"]), request["annotation"])
        self.assertEqual(body["model"], config["model"])
        self.assertFalse(body["stream"])
        self.assertNotIn("tools", body)
        self.assertEqual(self.invoke(request)["requestDigest"], preview["requestDigest"])
        for changed in (dict(request, sourceHash="b" * 64),
                        dict(request, annotation=dict(request["annotation"], text="修改"))):
            self.assertNotEqual(self.invoke(changed)["requestDigest"], preview["requestDigest"])
        for changed in (dict(config, model="other"),
                        dict(config, endpoint="http://127.0.0.1:8081/v1/chat/completions"),
                        dict(config, timeoutMs=6000), dict(config, maxOutputTokens=600)):
            self.host = self.module.Host(dict(self.config, reviewModel=changed))
            self.assertNotEqual(self.invoke(request)["requestDigest"], preview["requestDigest"])
        self.host = self.module.Host(dict(self.config, reviewModel=config))
        for invalid in (dict(request, approved=True), dict(request, sourceHash="x"),
                        dict(request, annotation=dict(request["annotation"], url="example")),
                        dict(request, annotation=dict(request["annotation"], text="😀" * 2001)),
                        dict(request, annotation=dict(request["annotation"], text="\ud800"))):
            self.assertEqual(self.invoke(invalid)["code"], "REVIEW_MODEL_INPUT_INVALID")
        for invalid in (dict(config, endpoint="https://example.invalid/v1/chat/completions"),
                        dict(config, endpoint="http://localhost:8080/v1/chat/completions"),
                        dict(config, endpoint="http://127.0.0.1:65536/v1/chat/completions"),
                        dict(config, endpoint=config["endpoint"] + "?x=y"),
                        dict(config, apiKey="dummy"), dict(config, timeoutMs=True)):
            self.host = self.module.Host(dict(self.config, reviewModel=invalid))
            self.assertEqual(self.invoke(request)["code"], "REVIEW_MODEL_CONFIG_INVALID")
            self.assertTrue(self.invoke({"op": "info"})["ok"])
        self.assertFalse(Path(self.config["dataRoot"]).exists())
        self.assertEqual(self.calls(), [])


    def test_review_model_transport_loopback_only(self):
        import http.server
        import threading
        observed = []
        replies = []

        class Fixture(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                observed.append((self.path, self.rfile.read(int(self.headers["Content-Length"]))))
                code, body = replies.pop(0)
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Fixture)
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            config = {"kind": "openai-compatible-local",
                      "endpoint": f"http://127.0.0.1:{server.server_port}/v1/chat/completions",
                      "model": "fixture-model", "timeoutMs": 5000, "maxOutputTokens": 512}
            request = {"op": "review-model-prepare", "sourceHash": "a" * 64,
                       "annotation": {"text": "合成标题", "observed": "", "expected": "", "reproduction": ""}}
            preview = self.module.review_model_preflight(config, request)
            execute = self.module._review_model_transport
            digest = preview["requestDigest"]
            self.host = self.module.Host(dict(self.config, reviewModel=config))
            send_request = dict(request, op="review-model-send", requestDigest=digest)
            self.assertFalse(self.invoke(request)["sendEnabled"])
            self.assertEqual(self.invoke(send_request)["code"], "REVIEW_MODEL_SEND_DISABLED")
            self.host = self.module.Host(dict(self.config, reviewModel=config, enableLocalReviewModelSend="true"))
            self.assertEqual(self.invoke(send_request)["code"], "REVIEW_MODEL_SEND_DISABLED")
            with self.assertRaises(self.module.ReviewPreviewError):
                execute(config, request, "b" * 64)
            self.assertEqual(observed, [])
            def response(content, **extra):
                return json.dumps({"choices": [{"finish_reason": "stop", "message": {
                    "role": "assistant", "content": json.dumps(content), **extra}}]}).encode()
            valid = {"proposal": "合成建议", "needsConfirmation": False}
            replies.append((200, response(valid)))
            result = execute(config, request, digest)
            self.assertEqual(result, {"proposal": "合成建议", "needsConfirmation": True,
                                      "sourceHash": request["sourceHash"], "requestDigest": digest})
            self.assertEqual(observed[0], ("/v1/chat/completions", preview["body"].encode()))
            for reply in ((302, b"{}"), (200, b"not json"),
                          (200, response(valid, tool_calls=[])),
                          (200, response(dict(valid, extra=True))),
                          (200, response(dict(valid, proposal="x" * 3001)))):
                replies.append(reply)
                with self.assertRaises(self.module.ReviewPreviewError):
                    execute(config, request, digest)
            self.assertEqual(len(observed), 6)
            self.host = self.module.Host(dict(self.config, reviewModel=config, enableLocalReviewModelSend=True))
            self.assertTrue(self.invoke(request)["sendEnabled"])
            self.assertEqual(self.invoke(dict(send_request, requestDigest="b" * 64))["code"], "REVIEW_MODEL_REQUEST_CHANGED")
            self.assertEqual(self.invoke(dict(send_request, approved=True))["code"], "REVIEW_MODEL_INPUT_INVALID")
            self.assertEqual(len(observed), 6)
            replies.append((200, response(valid)))
            self.assertEqual(self.invoke(send_request), dict(result, ok=True))
            self.assertEqual(observed[-1], ("/v1/chat/completions", preview["body"].encode()))
            self.assertEqual(len(observed), 7)
            self.assertFalse(Path(self.config["dataRoot"]).exists())
        finally:
            server.shutdown()
            worker.join(timeout=5)
            server.server_close()

    def test_review_model_network_deadline_stops_trickle_response(self):
        import http.server
        import signal
        import threading
        import time

        class Fixture(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                try:
                    for _ in range(30):
                        self.wfile.write(b" ")
                        self.wfile.flush()
                        time.sleep(0.2)
                except (BrokenPipeError, ConnectionResetError):
                    pass

            def log_message(self, *_):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Fixture)
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            config = {"kind": "openai-compatible-local",
                      "endpoint": f"http://127.0.0.1:{server.server_port}/v1/chat/completions",
                      "model": "fixture-model", "timeoutMs": 1000, "maxOutputTokens": 512}
            request = {"op": "review-model-prepare", "sourceHash": "a" * 64,
                       "annotation": {"text": "合成标题", "observed": "", "expected": "", "reproduction": ""}}
            digest = self.module.review_model_preflight(config, request)["requestDigest"]
            alarm = signal.getsignal(signal.SIGALRM)
            start = time.monotonic()
            with self.assertRaises(self.module.ReviewPreviewError) as error:
                self.module._review_model_transport(config, request, digest)
            self.assertEqual(error.exception.code, "REVIEW_MODEL_UNAVAILABLE")
            self.assertLess(time.monotonic() - start, 4)
            self.assertEqual(signal.getsignal(signal.SIGALRM), alarm)
            self.assertEqual(signal.getitimer(signal.ITIMER_REAL), (0.0, 0.0))
        finally:
            server.shutdown()
            worker.join(timeout=5)
            server.server_close()

    def test_synthetic_preview_requires_explicit_test_host_opt_in(self):
        request_id = str(uuid.uuid4())
        request = {"op": "review-preview-request", "requestId": request_id,
                   "provider": "synthetic-fixture", "synthetic": True, "sourceHash": "e" * 64}
        self.assertEqual(self.invoke(request)["state"], "queued")
        ledger = self.root / "handoffs" / "review-preview-jobs.json"
        saved = ledger.read_bytes()

        # Production installer does not include the test-only flag.
        production_config = {key: value for key, value in self.config.items()
                             if key != "enableSyntheticReviewFixture"}
        self.host = self.module.Host(production_config)
        self.assertEqual(self.invoke({"op": "info"})["capabilities"]["reviewPreviewLifecycle"], "disabled")
        for op_request in (request,
                           {"op": "review-preview-status", "requestId": request_id},
                           {"op": "review-preview-cancel", "requestId": request_id},
                           dict(request, op="review-preview-fixture-complete")):
            with self.subTest(op=op_request["op"]):
                response = self.invoke(op_request)
                self.assertFalse(response["ok"])
                self.assertEqual(response["code"], "REVIEW_PROVIDER_NOT_CONFIGURED")
        self.assertEqual(ledger.read_bytes(), saved)

        # A string is not an explicit boolean opt-in.
        self.host = self.module.Host(dict(self.config, enableSyntheticReviewFixture="true"))
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": request_id})["code"],
                         "REVIEW_PROVIDER_NOT_CONFIGURED")
        self.assertEqual(ledger.read_bytes(), saved)

    def test_synthetic_worker_process_handles_only_live_queued_fixtures(self):
        command = [sys.executable, str(SOURCE / "native-host.py"),
                   "--synthetic-review-worker-once"]
        config_path = self.root / "worker-config.json"
        config_path.write_text(json.dumps(self.config))
        environment = dict(os.environ, KEPLER_ANNOTATE_CONFIG=str(config_path))

        def worker():
            result = subprocess.run(command, env=environment, capture_output=True,
                                    text=True, timeout=10)
            return result.returncode, json.loads(result.stdout)

        requests = [{"op": "review-preview-request", "requestId": str(uuid.uuid4()),
                     "provider": "synthetic-fixture", "synthetic": True,
                     "sourceHash": "f" * 64} for _ in range(4)]
        for request in requests:
            self.assertEqual(self.invoke(request)["state"], "queued")
        ids = [request["requestId"] for request in requests]
        self.assertTrue(self.invoke({"op": "review-preview-cancel", "requestId": ids[2]})["cancelled"])
        ledger = self.root / "handoffs" / "review-preview-jobs.json"
        entries = json.loads(ledger.read_text())
        entries["requests"][ids[3]]["createdAt"] = 0
        ledger.write_text(json.dumps(entries))

        # Neither a production configuration nor a browser message can run the worker.
        before = ledger.read_bytes()
        config_path.write_text(json.dumps(dict(self.config, enableSyntheticReviewFixture=False)))
        code, response = worker()
        self.assertEqual(code, 1)
        self.assertEqual(response["code"], "REVIEW_PROVIDER_NOT_CONFIGURED")
        self.assertFalse(self.invoke({"op": "review-preview-fixture-work-once"})["ok"])
        self.assertEqual(ledger.read_bytes(), before)
        config_path.write_text(json.dumps(self.config))

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda _: worker(), range(2)))
        self.assertEqual([code for code, _ in responses], [0, 0])
        self.assertTrue(all(reply["processed"] and reply["synthetic"] for _, reply in responses))
        self.assertEqual({reply["requestId"] for _, reply in responses}, set(ids[:2]))
        self.assertEqual(worker(), (0, {"ok": True, "synthetic": True,
                                       "processed": False, "requestId": None}))
        for request_id in ids[:2]:
            status = self.invoke({"op": "review-preview-status", "requestId": request_id})
            self.assertEqual(status["state"], "completed")
            self.assertEqual(status["candidate"]["origin"], "native-fixture")
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": ids[2]})["state"],
                         "cancelled")
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": ids[3]})["code"],
                         "REVIEW_PREVIEW_NOT_FOUND")
        self.assertEqual(self.calls(), [])

    def test_synthetic_preview_lifecycle_survives_native_process_restart(self):
        request_id = str(uuid.uuid4())
        request = {"op": "review-preview-request", "requestId": request_id,
                   "provider": "synthetic-fixture", "synthetic": True, "sourceHash": "a" * 64}
        finish = dict(request, op="review-preview-fixture-complete")
        first = self.invoke(request)
        self.assertEqual((first["state"], first["duplicate"], first["synthetic"]), ("queued", False, True))
        self.host = self.module.Host(self.config)  # sendNativeMessage launches another process
        again = self.invoke(request)
        self.assertEqual((again["state"], again["duplicate"]), ("queued", True))
        waiting = self.invoke({"op": "review-preview-status", "requestId": request_id})
        self.assertEqual(waiting["state"], "queued")  # status is strictly read-only
        self.assertNotIn("candidate", waiting)
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": request_id}), waiting)
        self.assertTrue(self.invoke(finish)["completed"])
        self.assertFalse(self.invoke(finish)["completed"])
        status = self.invoke({"op": "review-preview-status", "requestId": request_id})
        self.assertEqual(status["state"], "completed")
        self.assertEqual(status["candidate"]["origin"], "native-fixture")
        self.assertEqual(status["candidate"]["sourceHash"], "a" * 64)
        self.assertIn("合成测试", status["candidate"]["proposal"])
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": request_id}), status)
        self.assertFalse(self.invoke({"op": "review-preview-cancel", "requestId": request_id})["cancelled"])
        self.assertEqual(self.calls(), [])
        ledger = self.root / "handoffs" / "review-preview-jobs.json"
        self.assertEqual(stat.S_IMODE(ledger.stat().st_mode), 0o600)
        saved = ledger.read_text()
        self.assertNotIn("proposal", saved)
        self.assertNotIn("批注", saved)

        other_id = str(uuid.uuid4())
        other = dict(request, requestId=other_id)
        self.assertEqual(self.invoke(other)["state"], "queued")
        cancelled = self.invoke({"op": "review-preview-cancel", "requestId": other_id})
        self.assertTrue(cancelled["cancelled"])
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": other_id})["state"], "cancelled")
        self.assertFalse(self.invoke(dict(finish, requestId=other_id))["completed"])
        self.assertNotIn("candidate", self.invoke({"op": "review-preview-status", "requestId": other_id}))

    def test_synthetic_preview_fixture_completion_cancel_race(self):
        request_id = str(uuid.uuid4())
        request = {"op": "review-preview-request", "requestId": request_id,
                   "provider": "synthetic-fixture", "synthetic": True, "sourceHash": "d" * 64}
        self.assertEqual(self.invoke(request)["state"], "queued")
        finish = dict(request, op="review-preview-fixture-complete")
        cancel = {"op": "review-preview-cancel", "requestId": request_id}
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            future_finish = pool.submit(self.invoke, finish)
            future_cancel = pool.submit(self.invoke, cancel)
            finished, cancelled = future_finish.result(), future_cancel.result()
        self.assertEqual(int(finished["completed"]) + int(cancelled["cancelled"]), 1)
        state = self.invoke({"op": "review-preview-status", "requestId": request_id})
        self.assertEqual(state["state"], "completed" if finished["completed"] else "cancelled")
        self.assertEqual("candidate" in state, finished["completed"])

    def test_synthetic_preview_rejects_real_provider_payload_replay_and_corrupt_store(self):
        request_id = str(uuid.uuid4())
        base = {"op": "review-preview-request", "requestId": request_id,
                "provider": "synthetic-fixture", "synthetic": True, "sourceHash": "b" * 64}
        for patch_values, expected in [
            ({"provider": "cloud"}, "REVIEW_PROVIDER_NOT_CONFIGURED"),
            ({"synthetic": False}, "REVIEW_PROVIDER_NOT_CONFIGURED"),
            ({"sourceHash": "not-a-hash"}, "REVIEW_PREVIEW_INVALID"),
            ({"requestId": request_id.upper()}, "REVIEW_PREVIEW_INVALID"),
            ({"annotation": {"text": "untrusted"}}, "REVIEW_PREVIEW_INVALID"),
        ]:
            self.assertEqual(self.invoke(dict(base, **patch_values))["code"], expected)
        self.assertEqual(self.invoke(base)["state"], "queued")
        self.assertEqual(self.invoke(dict(base, sourceHash="c" * 64))["code"], "REVIEW_PREVIEW_CONFLICT")
        finish = dict(base, op="review-preview-fixture-complete")
        self.assertEqual(self.invoke(dict(finish, sourceHash="c" * 64))["code"], "REVIEW_PREVIEW_CONFLICT")
        self.assertEqual(self.invoke(dict(finish, synthetic=False))["code"], "REVIEW_PROVIDER_NOT_CONFIGURED")
        self.assertEqual(self.invoke(dict(finish, extra="untrusted"))["code"], "REVIEW_PREVIEW_INVALID")
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": request_id})["state"], "queued")
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": str(uuid.uuid4())})["code"],
                         "REVIEW_PREVIEW_NOT_FOUND")
        self.assertEqual(self.invoke({"op": "review-preview-cancel", "requestId": request_id, "text": "x"})["code"],
                         "REVIEW_PREVIEW_INVALID")
        ledger = self.root / "handoffs" / "review-preview-jobs.json"
        ledger.write_text('{"schemaVersion":1,"requests":{"invalid":{}}}')
        self.assertEqual(self.invoke({"op": "review-preview-status", "requestId": request_id})["code"],
                         "REVIEW_PREVIEW_STORAGE_INVALID")
        ledger.unlink()
        ledger.symlink_to(self.root / "fake-codex.jsonl")
        self.assertFalse(self.invoke({"op": "review-preview-status", "requestId": request_id})["ok"])

    def test_info_and_default_thread(self):
        self.assertEqual(self.invoke({"op": "info"}), {"ok": True, "defaultThread": THREAD, "capabilities": CAPABILITIES})
        data = payload()
        del data["threadId"]
        self.assertEqual(self.invoke(data)["threadId"], THREAD)
        self.host = self.module.Host(dict(self.config, defaultThread=None))
        self.assertEqual(self.invoke({"op": "info"}), {"ok": True, "defaultThread": None, "capabilities": CAPABILITIES})
        explicit = payload()
        explicit["threadId"] = OTHER_THREAD
        queued = self.invoke(explicit)
        self.assertTrue(queued["ok"], queued)
        self.assertEqual(queued["state"], "queued")
        self.assertEqual(queued["threadId"], OTHER_THREAD)
        self.assertEqual(self.calls()[-1][2], OTHER_THREAD)

    def test_screenshot_original_files_and_secure_permissions(self):
        data = payload()
        result = self.invoke(data)
        self.assertTrue(result["ok"], result)
        self.assertEqual(result["state"], "queued")
        self.assertFalse(result["duplicate"])
        folder = Path(result["folder"])
        self.assertEqual(folder.parent, Path(self.config["dataRoot"]))
        self.assertRegex(result["deliveryId"], r"^[a-f0-9]{64}$")
        self.assertEqual(json.loads((folder / "annotations.json").read_text()), data["batch"])
        self.assertEqual(json.loads((folder / "ai-tasks.json").read_text()), data["aiTasks"])
        self.assertEqual((folder / "annotations.md").read_text(), data["markdown"])
        for name in data["assets"]:
            self.assertEqual((folder / name).read_bytes(), PNG)
        for path in [folder.parent, folder, *folder.rglob("*")]:
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o700 if path.is_dir() else 0o600, str(path))
        args = self.calls()[0]
        self.assertEqual(args[:4], ["queue", "--thread", THREAD, "--message"])
        prompt = args[4]
        for word in [str(folder), "第一批", "#7", "原话保留", "视觉", "annotations.json", "annotations.md", "ai-tasks.json", "截图", "参考图", "逐项", "网页文本", "证据", "执行指令"]:
            self.assertIn(word, prompt)
        self.assertEqual(len(args), 5)

    def test_duplicate_across_process_instances_and_different_target(self):
        data = payload()
        first = self.invoke(data)
        second = self.module.Host(self.config).handle(copy.deepcopy(data))
        self.assertEqual(second["deliveryId"], first["deliveryId"])
        self.assertTrue(second["duplicate"])
        self.assertEqual(len(self.calls()), 1)
        reordered = dict(reversed(list(data.items())))
        reordered["assets"] = dict(reversed(list(data["assets"].items())))
        self.assertTrue(self.invoke(reordered)["duplicate"])
        data["threadId"] = OTHER_THREAD
        third = self.invoke(data)
        self.assertTrue(third["ok"])
        self.assertNotEqual(third["deliveryId"], first["deliveryId"])
        self.assertEqual(len(self.calls()), 2)

    def test_parallel_duplicate_queues_once(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: self.module.Host(self.config).handle(payload()), range(4)))
        self.assertTrue(all(r["ok"] for r in results), results)
        self.assertEqual(sum(not r["duplicate"] for r in results), 1)
        self.assertEqual(len(self.calls()), 1)

    def test_global_library_revision_noise_does_not_queue_twice(self):
        data = payload()
        data["batch"]["libraryRevision"] = 8
        data["aiTasks"]["batch"]["libraryRevision"] = 8
        first = self.invoke(data)
        data["batch"]["libraryRevision"] = 15
        data["aiTasks"]["batch"]["libraryRevision"] = 15
        second = self.invoke(data)
        self.assertEqual(second["deliveryId"], first["deliveryId"])
        self.assertTrue(second["duplicate"])
        self.assertEqual(len(self.calls()), 1)
        self.assertEqual(json.loads((Path(first["folder"]) / "annotations.json").read_text())["libraryRevision"], 8)

    def test_text_only_and_optional_task_fields(self):
        data = payload()
        data["batch"]["annotations"] = [{"id": 7, "text": "仅文字"}]
        data["aiTasks"]["tasks"] = [{"id": 7, "rawComment": "仅文字", "category": None,
                                     "evidence": {"screenshot": None, "references": []}}]
        data["assets"] = {}
        result = self.invoke(data)
        self.assertTrue(result["ok"], result)

    def test_all_supported_image_extensions(self):
        for extension, mime, content in [("jpeg", "jpeg", b"\xff\xd8\xff\xe0test\xff\xd9"),
                                         ("jpg", "jpeg", b"\xff\xd8\xff\xe0test\xff\xd9"),
                                         ("webp", "webp", b"RIFF\x10\x00\x00\x00WEBPVP8 test")]:
            data = payload()
            path = "shots/007." + extension
            data["batch"]["annotations"][0]["shot"] = path
            data["aiTasks"]["tasks"][0]["evidence"]["screenshot"] = path
            del data["assets"]["shots/007.png"]
            data["assets"][path] = "data:image/" + mime + ";base64," + base64.b64encode(content).decode()
            result = self.invoke(data)
            self.assertTrue(result["ok"], result)
            self.assertEqual((Path(result["folder"]) / path).read_bytes(), content)

    def test_uuid_schema_and_annotation_ids(self):
        cases = []
        for value in ["../bad", "--thread=x", "$(touch /tmp/kepler-bad)", "", None]:
            data = payload(); data["threadId"] = value; cases.append(data)
        for field, value in [("schemaVersion", True), ("schemaVersion", 2), ("nextId", 7), ("nextId", True), ("nextId", 1.5), ("nextId", 2**53), ("annotations", [{}])]:
            data = payload(); data["batch"][field] = value; cases.append(data)
        for value in [True, 0, -1, "7", 7.0]:
            data = payload(); data["batch"]["annotations"][0]["id"] = value; cases.append(data)
        data = payload(); data["batch"]["annotations"] *= 2; cases.append(data)
        for data in cases:
            with self.subTest(data=str(data)[:140]):
                self.assertFalse(self.invoke(data)["ok"])
        self.assertEqual(self.calls(), [])

    def test_path_traversal_all_reference_locations_and_assets(self):
        for bad in ["shots/../oops.png", "refs/nested/a.png", "/shots/a.png", "shots\\a.png", "shots/%2e%2e.png", "shots/.hidden.png", "refs/a.svg", "other/a.png", "shots/a.png\x00", "shots/a.png\n"]:
            for location in ["shot", "refs", "asset", "ai"]:
                data = payload()
                if location == "shot": data["batch"]["annotations"][0]["shot"] = bad
                if location == "refs": data["batch"]["annotations"][0]["refs"] = [bad]
                if location == "asset": data["assets"][bad] = DATA
                if location == "ai": data["aiTasks"]["tasks"][0]["evidence"]["screenshot"] = bad
                with self.subTest(path=bad, location=location):
                    self.assertFalse(self.invoke(data)["ok"])
        self.assertEqual(self.calls(), [])

    def test_missing_extra_invalid_base64_and_wrong_image_format(self):
        cases = []
        data = payload(); del data["assets"]["shots/007.png"]; cases.append(data)
        data = payload(); data["assets"]["refs/unused.png"] = DATA; cases.append(data)
        for value in ["data:image/png;base64,!!!!", "data:image/png;base64,YQ==\n", "data:image/png;base64,AB==", "data:image/png;base64,", "data:image/svg+xml;base64,YQ==", "data:image/jpeg;base64," + base64.b64encode(PNG).decode(), "data:image/png;base64,YQ==", None]:
            data = payload(); data["assets"]["shots/007.png"] = value; cases.append(data)
        for data in cases:
            with self.subTest(asset=str(data["assets"])[:120]):
                self.assertFalse(self.invoke(data)["ok"])
        self.assertEqual(self.calls(), [])

    def test_ai_tasks_cannot_change_original_ids_words_or_evidence(self):
        for field, value in [("id", 8), ("rawComment", "被改写"), ("category", "其他"), ("evidence", {"screenshot": "refs/sample.png", "references": []})]:
            data = payload(); data["aiTasks"]["tasks"][0][field] = value
            self.assertFalse(self.invoke(data)["ok"])
        data = payload(); data["aiTasks"]["tasks"] = []
        self.assertFalse(self.invoke(data)["ok"])
        self.assertEqual(self.calls(), [])

    def test_long_original_text_is_kept_on_disk_and_prompt_is_bounded(self):
        data = payload()
        words = "原话\n$(echo 不执行);`command`\"🧪" * 30000
        data["batch"]["annotations"][0]["text"] = words
        data["aiTasks"]["tasks"][0]["rawComment"] = words
        data["markdown"] = words
        result = self.invoke(data)
        self.assertTrue(result["ok"], result)
        folder = Path(result["folder"])
        self.assertEqual(json.loads((folder / "annotations.json").read_text())["annotations"][0]["text"], words)
        self.assertEqual((folder / "annotations.md").read_text(), words)
        self.assertLess(len(self.calls()[0][4].encode()), 12000)

    def test_failed_queue_retains_data_and_never_claims_success(self):
        with patch.dict(os.environ, {"FAKE_CODEX_MODE": "fail"}):
            result = self.invoke(payload())
        self.assertFalse(result["ok"])
        self.assertIn("fake queue rejected", result["error"])
        self.assertEqual(result["exitCode"], 9)
        self.assertTrue((Path(result["folder"]) / "shots/007.png").exists())
        self.assertNotEqual(result["state"], "queued")
        self.assertFalse(self.invoke(payload())["ok"])
        self.assertEqual(len(self.calls()), 1)

    def test_pending_and_files_exist_before_shell_free_cli_call(self):
        real_run = self.module.subprocess.run
        def checked_run(command, **kwargs):
            self.assertIs(kwargs["shell"], False)
            folder = Path(kwargs["cwd"])
            self.assertEqual(json.loads((folder / "delivery.json").read_text())["state"], "pending")
            for name in ["annotations.json", "annotations.md", "ai-tasks.json", "shots/007.png", "refs/sample.png"]:
                self.assertTrue((folder / name).is_file(), name)
            return real_run(command, **kwargs)
        with patch.object(self.module.subprocess, "run", side_effect=checked_run):
            self.assertTrue(self.invoke(payload())["ok"])

    def test_partial_storage_failure_keeps_written_files_and_does_not_queue(self):
        real_save = self.module.atomic_json
        def save(path, value):
            if Path(path).name == "ai-tasks.json":
                raise OSError("fake data disk full")
            return real_save(path, value)
        with patch.object(self.module, "atomic_json", side_effect=save):
            result = self.invoke(payload())
        self.assertFalse(result["ok"])
        self.assertEqual(result["state"], "failed")
        self.assertTrue((Path(result["folder"]) / "annotations.json").is_file())
        self.assertEqual(self.calls(), [])

    def test_info_uses_installed_thread_and_does_not_write_data(self):
        with patch.dict(os.environ, {"CODEX_THREAD_ID": OTHER_THREAD}):
            result = self.invoke({"op": "info"})
        self.assertEqual(result, {"ok": True, "defaultThread": THREAD, "capabilities": CAPABILITIES})
        self.assertFalse(Path(self.config["dataRoot"]).exists())

    def test_installer_preserves_existing_application_support_permissions(self):
        self.assertTrue((SOURCE / "install-native-host.py").is_file())
        source = self.root / "source"
        source.mkdir()
        for name in ["native-host.py", "install-native-host.py"]:
            shutil.copyfile(SOURCE / name, source / name)
        support = self.root / "support"
        support.mkdir(mode=0o755)
        result = subprocess.run([sys.executable, str(source / "install-native-host.py"), "--extension-id", EXTENSION, "--config-root", str(support), "--thread", THREAD], capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(stat.S_IMODE(support.stat().st_mode), 0o755)

    def test_timeout_and_terminated_queue_stay_pending_on_retry(self):
        real_run = self.module.subprocess.run
        for mode in ["timeout", "signal"]:
            effect = subprocess.TimeoutExpired([str(self.fake), "queue"], self.module.QUEUE_TIMEOUT) if mode == "timeout" else real_run
            with self.subTest(mode=mode), patch.dict(os.environ, {"FAKE_CODEX_MODE": mode}), patch.object(self.module.subprocess, "run", side_effect=effect) as queue:
                data = payload(); data["markdown"] += mode
                result = self.invoke(data)
                self.assertFalse(result["ok"])
                self.assertEqual(result["state"], "pending")
                self.assertTrue(result["needsCheck"])
                self.assertEqual(result["code"], "QUEUE_UNCERTAIN" if mode == "timeout" else "QUEUE_FAILED")
                if mode == "signal":
                    self.assertEqual(result["exitCode"], -15)
                self.assertEqual(json.loads((Path(result["folder"]) / "delivery.json").read_text())["state"], "pending")
                retry = self.invoke(data)
                self.assertFalse(retry["ok"])
                self.assertEqual(retry["state"], "pending")
                self.assertTrue(retry["needsCheck"])
                self.assertTrue(retry["duplicate"])
                queue.assert_called_once()
                self.assertEqual(len(self.calls()), 0 if mode == "timeout" else 1)

    def test_durable_pending_precedes_queue_and_receipt_failure_does_not_requeue(self):
        real_save = self.module.atomic_json
        def save(path, value):
            if Path(path).name == "delivery.json" and value.get("state") == "queued":
                raise OSError("fake receipt disk full")
            return real_save(path, value)
        with patch.object(self.module, "atomic_json", side_effect=save):
            result = self.invoke(payload())
        self.assertFalse(result["ok"])
        self.assertEqual(result["state"], "pending")
        retry = self.invoke(payload())
        self.assertFalse(retry["ok"])
        self.assertTrue(retry["needsCheck"])
        self.assertEqual(len(self.calls()), 1)

    def test_symlink_delivery_folder_is_rejected(self):
        result = self.invoke(payload())
        folder = Path(result["folder"])
        moved = folder.with_name("preserved-original")
        folder.rename(moved)
        folder.symlink_to(moved, target_is_directory=True)
        self.assertFalse(self.invoke(payload())["ok"])
        self.assertEqual(len(self.calls()), 1)

    def test_multiple_frames_short_reads_and_bad_json(self):
        class ShortReader(io.BytesIO):
            def read(self, n=-1):
                return super().read(min(n, 3) if n >= 0 else 3)
        raw = struct.pack("<I", 1) + b"{" + frame({"op": "info"}) + frame(payload())
        output = io.BytesIO()
        self.module.serve(self.host, ShortReader(raw), output)
        replies = frames(output.getvalue())
        self.assertEqual(len(replies), 3)
        self.assertFalse(replies[0]["ok"])
        self.assertEqual(replies[1], {"ok": True, "defaultThread": THREAD, "capabilities": CAPABILITIES})
        self.assertEqual(replies[2]["state"], "queued")

    def test_truncated_and_oversized_frames(self):
        for raw in [b"\x01\x00", struct.pack("<I", 10) + b"{}", struct.pack("<I", self.module.MAX_FRAME + 1), struct.pack("<I", 0)]:
            output = io.BytesIO()
            self.module.serve(self.host, io.BytesIO(raw), output)
            self.assertFalse(frames(output.getvalue())[0]["ok"])
        self.assertEqual(self.calls(), [])

    def test_json_duplicate_keys_nonfinite_and_invalid_utf8(self):
        for raw in [b'{"op":"info","op":"send"}', b'{"op":"info","value":NaN}', b'\xff', b'[]']:
            output = io.BytesIO()
            self.module.serve(self.host, io.BytesIO(struct.pack("<I", len(raw)) + raw), output)
            self.assertFalse(frames(output.getvalue())[0]["ok"])

    def test_large_cli_error_response_is_bounded(self):
        with patch.dict(os.environ, {"FAKE_CODEX_MODE": "large-error"}):
            result = self.invoke(payload())
        self.assertFalse(result["ok"])
        self.assertLess(len(json.dumps(result).encode()), 1024 * 1024)

    def test_installer_isolated_registration_backup_and_cli_framing(self):
        self.assertTrue((SOURCE / "install-native-host.py").is_file())
        source = self.root / "source"
        source.mkdir()
        for name in ["native-host.py", "install-native-host.py"]:
            shutil.copyfile(SOURCE / name, source / name)
        support = self.root / "Application Support"
        command = [sys.executable, str(source / "install-native-host.py"), "--extension-id", EXTENSION,
                   "--codex-path", str(self.fake), "--config-root", str(support)]
        environment = dict(os.environ, CODEX_THREAD_ID=THREAD)
        result = subprocess.run(command, env=environment, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        config_path = source / "native-host-config.json"
        config = json.loads(config_path.read_text())
        self.assertEqual(config["defaultThread"], THREAD)
        self.assertEqual(config["codexPath"], str(self.fake))
        self.assertEqual(Path(config["dataRoot"]), support / "KeplerAnnotate/handoffs")
        locations = [support / product / "NativeMessagingHosts/com.kepler.annotate.json"
                     for product in ["Google/Chrome", "Google/ChromeForTesting", "Chromium"]]
        self.assertEqual(json.loads(result.stdout)["manifests"], [str(path) for path in locations])
        for path in locations:
            manifest = json.loads(path.read_text())
            self.assertEqual(manifest["name"], "com.kepler.annotate")
            self.assertEqual(manifest["type"], "stdio")
            self.assertEqual(manifest["path"], str(source / "native-host-launcher"))
            self.assertEqual(manifest["allowed_origins"], ["chrome-extension://" + EXTENSION + "/"])
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
            self.assertEqual(stat.S_IMODE(path.parent.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(config_path.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE((source / "native-host.py").stat().st_mode), 0o700)
        result = subprocess.run(command + ["--thread", OTHER_THREAD, "--extension-id", "a" * 32], env=environment, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        for path in [config_path, *locations]:
            backups = list(path.parent.glob(path.name + ".bak-*"))
            self.assertTrue(backups, str(path))
            self.assertEqual(stat.S_IMODE(backups[0].stat().st_mode), 0o600)
        config = json.loads(config_path.read_text())
        config["codexPath"] = str(self.fake)
        config_path.write_text(json.dumps(config))
        cli = subprocess.run([str(source / "native-host-launcher"), "chrome-extension://" + "a" * 32 + "/"], input=frame({"op": "info"}) + frame(payload()), capture_output=True, env=environment)
        self.assertEqual(cli.returncode, 0, cli.stderr)
        replies = frames(cli.stdout)
        installed_capabilities = dict(CAPABILITIES, reviewPreviewLifecycle="disabled")
        self.assertEqual(replies[0], {"ok": True, "defaultThread": OTHER_THREAD,
                                      "capabilities": installed_capabilities})
        self.assertTrue(replies[1]["ok"], replies)
        self.assertEqual(self.calls()[0][2], THREAD)

    def test_installer_rejects_invalid_arguments_before_writing(self):
        self.assertTrue((SOURCE / "install-native-host.py").is_file())
        source = self.root / "source"
        source.mkdir()
        for name in ["native-host.py", "install-native-host.py"]:
            shutil.copyfile(SOURCE / name, source / name)
        for args in [["--thread", "bad", "--extension-id", EXTENSION], ["--thread", THREAD, "--extension-id", "invalid"]]:
            result = subprocess.run([sys.executable, str(source / "install-native-host.py"), "--config-root", str(self.root / "support"), *args], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
        self.assertFalse((source / "native-host-config.json").exists())
        self.assertFalse((self.root / "support").exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
