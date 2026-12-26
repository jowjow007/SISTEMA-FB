import unittest
from deploy_pages import parse_config, project_branch, PROJECT, HOST, WORKER, FIREBASE

SAMPLE = f"""// Public web config only
export const settings = {{
  apiOrigin: '{WORKER}',
  firebase: {{ apiKey: 'AIza123456789012345678901234567890', authDomain: '{FIREBASE}.firebaseapp.com',
    projectId: '{FIREBASE}', appId: '1:123456:web:abc123', }}
}};
""".encode()


class Guards(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(parse_config(SAMPLE)["apiOrigin"], WORKER)

    def test_reject_unexpected(self):
        cases = [SAMPLE + b"fetch('https://example.com');",
                 SAMPLE.replace(FIREBASE.encode(), b"production-firebase"),
                 SAMPLE.replace(WORKER.encode(), b"https://other.workers.dev"),
                 SAMPLE.replace(b"appId:", b"secret:"),
                 SAMPLE.replace(b"appId:", b"projectId:")]
        for case in cases:
            with self.subTest(case=case):
                with self.assertRaises(ValueError):
                    parse_config(case)

    def test_project(self):
        valid = {"name": PROJECT, "subdomain": HOST, "domains": [HOST],
                 "production_branch": "main", "source": None}
        self.assertEqual(project_branch(valid), "main")
        for update in ({"name": "production"}, {"domains": [HOST, "production.example"]},
                       {"source": {"type": "github"}}, {"production_branch": "--bad"}):
            with self.assertRaises(ValueError):
                project_branch({**valid, **update})


if __name__ == "__main__":
    unittest.main()
