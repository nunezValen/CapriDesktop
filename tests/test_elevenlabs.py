import asyncio
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error

spec = importlib.util.spec_from_file_location('capri_voice', Path(__file__).parents[1] / 'scripts/capri_voice.py')
voice = importlib.util.module_from_spec(spec)
spec.loader.exec_module(voice)


class ElevenLabsTests(unittest.TestCase):
    def errors_for(self, config, code=None):
        failure = urllib.error.HTTPError('', 404, 'Not Found', {}, io.BytesIO(json.dumps({'detail': {'code': code}}).encode()))
        stderr = io.StringIO()
        with patch('urllib.request.urlopen', side_effect=failure) as request, contextlib.redirect_stderr(stderr):
            self.assertFalse(voice.synthesize_elevenlabs('Hi', 'unused.mp3', config))
        return request.call_count, stderr.getvalue()

    def test_no_voice_makes_no_request(self):
        calls, errors = self.errors_for({'api_key': 'key', 'voice_id': ''})
        self.assertEqual(calls, 0)
        self.assertIn('No voice selected', errors)

    def test_only_a_missing_voice_is_reported_as_one(self):
        config = {'api_key': 'key', 'voice_id': 'gone'}
        self.assertIn('[ElevenLabs] voice_not_found', self.errors_for(config, 'voice_not_found')[1])
        self.assertNotIn('voice_not_found', self.errors_for(config, 'model_not_found')[1])

    def test_changing_the_voice_does_not_reuse_the_cached_line(self):
        said = []

        def synthesize(_text, out, config, *_):
            said.append(config['voice_id'])
            Path(out).write_bytes(b'x' * 2048)
            return True

        with tempfile.TemporaryDirectory() as directory, \
                patch.object(voice, 'VOICE_DIR', directory), \
                patch.object(voice, 'load_env_file'), \
                patch.object(voice, 'synthesize_elevenlabs', side_effect=synthesize), \
                patch.object(voice, 'apply_audio_filter'), \
                contextlib.redirect_stdout(io.StringIO()):
            for voice_id in ('one', 'one', 'two'):
                config = {'provider': 'elevenlabs', 'elevenlabs': {'voice_id': voice_id}}
                Path(directory, 'voice_config.json').write_text(json.dumps(config))
                asyncio.run(voice.synthesize_speech('Hi', os.path.join(directory, 'out.mp3')))
        self.assertEqual(said, ['one', 'two'])


if __name__ == '__main__':
    unittest.main()
