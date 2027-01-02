import base64
import unittest

from app.ocr_inspector import (
    detect_mime_from_magic_bytes,
    extract_candidate_fields_from_text,
    inspect_file_header,
)


class TestOcrInspector(unittest.TestCase):
    def test_valid_pdf_png_jpeg_magic_bytes(self):
        self.assertEqual(detect_mime_from_magic_bytes(b"%PDF-1.7\n"), "application/pdf")
        self.assertEqual(detect_mime_from_magic_bytes(b"\x89PNG\r\n\x1a\nxxxx"), "image/png")
        self.assertEqual(detect_mime_from_magic_bytes(b"\xff\xd8\xff\xe0xxxx"), "image/jpeg")
        self.assertEqual(detect_mime_from_magic_bytes(b"RIFF\x00\x00\x00\x00WEBP"), "image/webp")

    def test_blocks_disguised_executable_and_html(self):
        exe_b64 = base64.b64encode(b"MZ\x90\x00\x03\x00fakepe").decode()
        res_exe = inspect_file_header("application/pdf", exe_b64)
        self.assertFalse(res_exe["safe"])
        self.assertIn("EXECUTABLE_PE_DETECTED", res_exe["flags"])

        html_b64 = base64.b64encode(b"<script>alert(1)</script>").decode()
        res_html = inspect_file_header("image/png", html_b64)
        self.assertFalse(res_html["safe"])
        self.assertIn("ACTIVE_MARKUP_DETECTED", res_html["flags"])

    def test_detects_mime_mismatch(self):
        png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\n123456").decode()
        res = inspect_file_header("application/pdf", png_b64)
        self.assertFalse(res["safe"])
        self.assertEqual(res["detected_mime"], "image/png")
        self.assertIn("MIME_TYPE_MISMATCH", res["flags"])

    def test_extracts_structured_fields_from_marksheet_text(self):
        sample = """
        Candidate Name: Ananya Iyer
        Reg No: STU26-CSE-0042
        DOB: 2006-04-12
        Email: ananya.iyer@ckmos.edu
        Aggregate: 94.5%
        Phone: +91 9876543210
        """
        fields = extract_candidate_fields_from_text(sample)
        self.assertEqual(fields["fullName"]["value"], "Ananya Iyer")
        self.assertEqual(fields["registrationNumber"]["value"], "STU26-CSE-0042")
        self.assertEqual(fields["dob"]["value"], "2006-04-12")
        self.assertEqual(fields["email"]["value"], "ananya.iyer@ckmos.edu")
        self.assertEqual(fields["boardScore"]["value"], "94.5%")
        self.assertEqual(fields["phone"]["value"], "+91 9876543210")


if __name__ == "__main__":
    unittest.main()
