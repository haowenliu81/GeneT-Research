"""Tests for tolerant UTF-8 / GBK text decoding."""

from pathlib import Path

from agent.text_encoding import decode_text_bytes, read_text_file


def test_decode_utf8_and_bom():
    text, enc = decode_text_bytes("hello 中文".encode("utf-8"))
    assert text == "hello 中文"
    assert enc == "utf-8"

    bommed = b"\xef\xbb\xbf" + "price".encode("utf-8")
    text, enc = decode_text_bytes(bommed)
    assert text == "price"
    assert enc == "utf-8-sig"


def test_decode_gbk_chinese_windows_text():
    # Classic intranet failure: GBK Chinese text is not valid UTF-8.
    sample = "价格：￥100".encode("gbk")
    try:
        sample.decode("utf-8")
        raise AssertionError("expected UnicodeDecodeError")
    except UnicodeDecodeError:
        pass

    text, enc = decode_text_bytes(sample)
    assert text == "价格：￥100"
    assert enc in {"gb18030", "gbk", "cp936"}
    # ￥ in GBK is A3 AE — ensure that byte is present in the source sample.
    assert b"\xa3" in sample


def test_decode_empty_and_replace_fallback():
    assert decode_text_bytes(b"") == ("", "utf-8")
    # Invalid for utf-8 and typical Chinese encodings — still returns something.
    text, enc = decode_text_bytes(b"\x80\x81\x82")
    assert isinstance(text, str)
    assert enc in {"utf-8-replace", "cp936", "gb18030", "gbk", "big5"}


def test_read_text_file_roundtrip(tmp_path: Path):
    path = tmp_path / "gbk.txt"
    path.write_bytes("测试文档".encode("gbk"))
    text, enc = read_text_file(path)
    assert text == "测试文档"
    assert enc in {"gb18030", "gbk", "cp936"}
