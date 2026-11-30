import runpy
import unittest
from email.message import Message
from io import BytesIO
from pathlib import Path

read_body = runpy.run_path(str(Path(__file__).with_name("verify-asx-status-widget.py")))["read_body"]


class WidgetFramingTest(unittest.TestCase):
    def response(self, data, length):
        response = BytesIO(data)
        response.headers = Message()
        if length is not None:
            response.headers["Content-Length"] = length
        return response

    def test_complete(self):
        self.assertEqual(read_body(self.response(b"test", "4")), b"test")

    def test_truncated_or_ambiguous(self):
        for length in ("1000", "invalid", "32769", None):
            with self.subTest(length=length), self.assertRaises(ValueError):
                read_body(self.response(b"test", length))


if __name__ == "__main__":
    unittest.main()
