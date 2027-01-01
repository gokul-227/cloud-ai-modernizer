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


def test_email_has_gradient_header_and_a_button_for_the_main_action() -> None:
    settings = Settings.model_construct(public_base_url="https://example.test", brand_name="Brand")
    body = _html(settings, "Your review is ready\nhttps://example.test/app/reviews/detail/?id=r1")
    assert "linear-gradient(135deg,#b5512f" in body
    assert ">Open the review</a>" in body
    assert body.count('href="https://example.test/app/reviews/detail/?id=r1"') == 2
