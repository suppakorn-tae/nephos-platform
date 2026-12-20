"""Check invalid OpenAPI structure and invalid schemas independently."""
import unittest

from jsonschema import ValidationError
from contract import validate_openapi


class OpenAPI(unittest.TestCase):
    def test_missing_version(self):
        with self.assertRaises(ValidationError):
            validate_openapi({"openapi": "3.1.0", "info": {"title": "example"}, "paths": {}})

    def test_invalid_component(self):
        with self.assertRaises(ValidationError):
            validate_openapi({"openapi": "3.1.0", "info": {"title": "example", "version": "1"},
                              "components": {"schemas": {"Example": {"type": "bad"}}}})
