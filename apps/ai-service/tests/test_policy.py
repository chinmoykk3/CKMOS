import unittest

from app.llm_provider import build_grounded_prompt, synthesize_answer
from app.policy import (
    ActorContext,
    KnowledgeChunk,
    evaluate_ocr_fields,
    filter_chunks_for_actor,
)


class AiPolicyTests(unittest.TestCase):
    def test_rag_filter_blocks_cross_tenant_role_and_scope(self) -> None:
        chunks = [
            KnowledgeChunk(
                chunk_id="c-public",
                source_id="s-1",
                source_title="Academic Calendar",
                tenant_id="t-1",
                allowed_roles=frozenset({"STUDENT", "FACULTY"}),
                confidentiality="public",
                text="Term starts July 15.",
            ),
            KnowledgeChunk(
                chunk_id="c-other-tenant",
                source_id="s-2",
                source_title="Other Univ Policy",
                tenant_id="t-2",
                allowed_roles=frozenset({"STUDENT"}),
                confidentiality="public",
                text="Secret other tenant data.",
            ),
            KnowledgeChunk(
                chunk_id="c-finance-only",
                source_id="s-3",
                source_title="Finance Ledger",
                tenant_id="t-1",
                allowed_roles=frozenset({"FINANCE_OFFICER"}),
                confidentiality="restricted",
                text="Internal reconciliation note.",
            ),
            KnowledgeChunk(
                chunk_id="c-other-dept",
                source_id="s-4",
                source_title="ECE Minutes",
                tenant_id="t-1",
                allowed_roles=frozenset({"HOD", "FACULTY", "STUDENT"}),
                confidentiality="internal",
                text="ECE specific memo.",
                scope_id="dept-ece",
            ),
            KnowledgeChunk(
                chunk_id="c-own-dept",
                source_id="s-5",
                source_title="CSE Minutes",
                tenant_id="t-1",
                allowed_roles=frozenset({"HOD", "FACULTY", "STUDENT"}),
                confidentiality="internal",
                text="CSE specific memo.",
                scope_id="dept-cse",
            ),
        ]

        student = ActorContext(
            tenant_id="t-1",
            roles=frozenset({"STUDENT"}),
            scope_ids=frozenset({"dept-cse"}),
        )
        permitted_ids = [c.chunk_id for c in filter_chunks_for_actor(chunks, student)]
        self.assertEqual(permitted_ids, ["c-public", "c-own-dept"])

    def test_ocr_flags_low_confidence_and_mismatches_without_auto_reject(self) -> None:
        results = evaluate_ocr_fields(
            extracted_fields={
                "fullName": ("Aarav Sharma", 0.98),
                "dob": ("2006-04-12", 0.72),
                "boardScore": ("92%", 0.95),
            },
            submitted_form={
                "fullName": "Aarav Sharma",
                "dob": "2006-04-12",
                "boardScore": "95%",
            },
            confidence_threshold=0.90,
        )
        by_name = {r.field_name: r for r in results}
        self.assertFalse(by_name["fullName"].needs_manual_review)
        self.assertTrue(by_name["dob"].needs_manual_review)
        self.assertIn("low_confidence", by_name["dob"].review_reason or "")
        self.assertTrue(by_name["boardScore"].needs_manual_review)
        self.assertIn("mismatch_with_form", by_name["boardScore"].review_reason or "")

    def test_grounded_prompt_and_stub_synthesis(self) -> None:
        chunk = KnowledgeChunk(
            chunk_id="c-1",
            source_id="s-1",
            source_title="Exam Policy 2026",
            tenant_id="t-1",
            allowed_roles=frozenset({"STUDENT"}),
            confidentiality="public",
            text="Minimum 75% attendance required to sit for final exams.",
        )
        prompt = build_grounded_prompt("What is attendance rule?", [chunk])
        self.assertIn("Exam Policy 2026", prompt)
        self.assertIn("75% attendance", prompt)

        answer, mode = synthesize_answer("What is attendance rule?", [chunk])
        self.assertEqual(mode, "read_only_stub")
        self.assertIn("1 permitted source", answer)

        empty_ans, empty_mode = synthesize_answer("Anything?", [])
        self.assertEqual(empty_mode, "no_sources")
        self.assertIn("No approved institutional sources", empty_ans)


if __name__ == "__main__":
    unittest.main()
