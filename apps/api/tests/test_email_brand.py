from acf.config import Settings
from acf.domains.notifications.email import _html


def test_email_mark_uses_public_origin_and_preserves_escaped_content() -> None:
    settings = Settings.model_construct(public_base_url="https://example.test/", brand_name="Tools & Code")
    body = _html(settings, "<project>\nhttps://example.test/app/settings/account/")
    assert 'src="https://example.test/light-80.png"' in body
    assert 'srcset="https://example.test/dark-80.png"' in body
    assert 'alt="Tools &amp; Code"' in body
    assert "&lt;project&gt;" in body
    assert 'href="https://example.test/app/settings/account/"' in body
