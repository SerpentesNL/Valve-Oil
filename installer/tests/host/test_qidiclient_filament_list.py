"""Every reviewed build of QIDI's touchscreen app is patched to read its filament list from Valve Oil's copy of the
filament library instead of QIDI's 0.4 mm filament file (openspec/specs/qidi-app-duties)."""
from __future__ import annotations

import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from installer.runtime import qidiclient_firmware_popup as popup

QIDI_PATH = b"/home/qidi/QIDI_Client/resource/filament_config/filament-0.4.json"
VALVE_OIL_PATH = b"/home/qidi/printer_data/valve_oil/qidi-filaments.json"

# QIDI's reviewed builds, by the stock app's SHA-256: the literal's file offset, found by its bytes, which occur once in
# each build, and the patched and blocked forms the release before the filament site wrote, or None for a build first
# reviewed with the filament site.
REVIEWED = {
    "b5285d1a52f1180757360d0893f0f8ed619aaaa31d2d621917c0a963bc3fde4e": (
        "Max 4 01.01.07.01", 0x55625C8,
        "b90d2d4807f3387c7642b8094ce79b5b807b53540008fa6793cec31167c7b00d",
        "10e74add2c9b760cd33d5b2661f145e1c1c0a37553bd9d40217a4dad3ebacd21"),
    "9287c89267f997c8a20d3f7d2f372a4d2cb96203c2ee461e6cf90bc69741e1d7": (
        "Max 4 01.01.07.02", 0x5568410,
        "0bdff27e75fe00492b4dcc650ba4e803b0786b9fc47179f206cde64bd33887ef",
        "71548e2b95a402ea6ecf1ac62adefb78516eead8dd7641b8efc24b633cb8e2d8"),
    "6c09a58a636427d468b77b78149e5305f0b1182e785a0abff67aec53b3aeb855": (
        "Plus 5 01.01.02.01", 0x5561618,
        "84109c22d3a8371c7e931b375e9b17cd09be9331b2c9d91af092c92456757685",
        "a269f8c78cee6bd227621cac9b1c25a28e032dbb5605d23f0e36c2731bab6aaf"),
    "51e8f485089febd97a0ba27874710c1e95c96d367700ed15d0c6b44a960c0e2a": (
        "Plus 5 01.01.02.02", 0x5568460,
        "6826fdfe607f9e7f00da88dd8ca66d242cdf3116c7e921f28cd7de0f66fcb1e6",
        "033363b9645bbe436edd271a54dfb77697d928f4bf05f2634fa40cc2e71ebfad"),
    "6beea0a13cc7448c7f6ab8c345915f22e6d5c04c917a66478d6e43b1ceecd6bf": (
        "Smart 5 01.01.02.01", 0x552A300,
        "28d91c938a0680dedaecfde16caa588debb0f8bf44e93e84d31a8b41e70b5f14",
        "3d72962950483e8484204b96db04f0e2c47c90190e94de128e59321e744a8883"),
    "17f28862359a06855fee1f3e542b335663e162d799153f9086f4c1cc366582d0": (
        "Q2 01.01.03.04", 0x5561128,
        "b9222c3500f7f38bedc9411164389ff4e8c664c34c955b5610562d61e375ca68",
        "254972175dde3fe31d9fb0d27808f72f5f540f293d8c1bb329deb20cf016c37b"),
    "3e7a8df8ffff6508b9d4900f1497c7a7c6ffecf4ea5a6a51b784f94209364a3a": ("Q2C 01.01.03.04", 0x555ECE8, None, None),
}
# installer/tests/helpers.py fake_qidiclient() adds a stand-in under this model, without the filament site.
STAND_IN_MODEL = "QD_TEST"


def filament_sites(build: popup.Build) -> list[popup.Site]:
    return [site for site in build.sites if site.original == QIDI_PATH]


class QidiclientFilamentList(unittest.TestCase):
    def test_every_qidi_build_is_listed_here(self) -> None:
        self.assertEqual({sha256 for sha256, build in popup.BUILDS.items() if build.model != STAND_IN_MODEL},
                         set(REVIEWED))

    def test_the_path_is_valve_oils_copy_padded_to_qidis_length(self) -> None:
        self.assertEqual(popup.QIDI_FILAMENT_LIST, QIDI_PATH)
        self.assertEqual(len(popup.VALVE_OIL_FILAMENT_LIST), len(QIDI_PATH))
        # The app builds its std::string through strlen, so the path ends at the first NUL.
        self.assertEqual(popup.VALVE_OIL_FILAMENT_LIST.split(b"\0")[0], VALVE_OIL_PATH)
        self.assertEqual(popup.VALVE_OIL_FILAMENT_LIST[len(VALVE_OIL_PATH):], bytes(len(QIDI_PATH) - len(VALVE_OIL_PATH)))

    def test_every_reviewed_build_reads_valve_oils_filament_list(self) -> None:
        for sha256, (name, offset, _, _) in REVIEWED.items():
            build = popup.BUILDS[sha256]
            with self.subTest(build=name):
                (site,) = filament_sites(build)
                self.assertEqual((site.offset, site.patched), (offset, popup.VALVE_OIL_FILAMENT_LIST))
                self.assertFalse(site.blocking or site.retired or site.duty)
                # Each site is written within one chunk of the copy.
                self.assertEqual(offset // popup.CHUNK, (offset + len(QIDI_PATH) - 1) // popup.CHUNK)
                for other in build.sites:
                    if other is not site:
                        self.assertTrue(other.offset + len(other.original) <= offset
                                        or offset + len(QIDI_PATH) <= other.offset)

    def test_forms_without_the_filament_site_are_finished_by_updates(self) -> None:
        for sha256, (name, _, patched, blocked) in REVIEWED.items():
            if patched is None:
                continue
            build = popup.BUILDS[sha256]
            with self.subTest(build=name):
                self.assertNotIn(build.patched_sha256, (patched, blocked))
                self.assertIn(patched, build.other_patched_sha256)
                self.assertIn(blocked, build.other_blocked_sha256)
                # An update keeps the earlier form's blocking.
                self.assertEqual(popup.patched_sha256(patched, block=None), build.patched_sha256)
                self.assertEqual(popup.patched_sha256(blocked, block=None), build.blocked_sha256)
                self.assertEqual(popup.stock_sha256(patched), sha256)
                self.assertEqual(popup.stock_sha256(blocked), sha256)


class FilamentListStandIn(unittest.TestCase):
    """A stand-in build with a filament site: an earlier form updates in place and uninstall puts QIDI's path back."""

    def setUp(self) -> None:
        self.stock = b"\x7fELF" + bytes(12) + popup.DETECTOR_CHANGED + bytes(12) + QIDI_PATH + bytes(7)
        offset = self.stock.index(QIDI_PATH)
        self.sites = (popup.Site(16, popup.DETECTOR_CHANGED, popup.DETECTOR_UNCHANGED),
                      popup.Site(offset, popup.QIDI_FILAMENT_LIST, popup.VALVE_OIL_FILAMENT_LIST))
        self.earlier = self.stock.replace(popup.DETECTOR_CHANGED, popup.DETECTOR_UNCHANGED)
        self.patched = self.earlier.replace(QIDI_PATH, popup.VALVE_OIL_FILAMENT_LIST)
        build = popup.Build(model=STAND_IN_MODEL, size=len(self.stock), sites=self.sites,
                            patched_sha256=self.sha(self.patched), blocked_sha256=self.sha(b"blocked"),
                            other_patched_sha256=(self.sha(self.earlier),))
        builds = mock.patch.dict(popup.BUILDS, {self.sha(self.stock): build})
        builds.start()
        self.addCleanup(builds.stop)
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)

    @staticmethod
    def sha(data: bytes) -> str:
        return hashlib.sha256(data).hexdigest()

    def write(self, name: str, data: bytes) -> Path:
        path = self.root / name
        path.write_bytes(data)
        return path

    def test_patch_writes_valve_oils_path(self) -> None:
        destination = self.root / "patched"
        popup.write_patched(self.write("stock", self.stock), destination, block=False)
        self.assertEqual(destination.read_bytes(), self.patched)
        self.assertIn(VALVE_OIL_PATH + b"\0", destination.read_bytes())

    def test_earlier_form_updates_in_place(self) -> None:
        earlier = self.write("earlier", self.earlier)
        self.assertTrue(popup.needs_patch(earlier, block=None))
        destination = self.root / "updated"
        popup.write_patched(earlier, destination, block=None)
        self.assertEqual(destination.read_bytes(), self.patched)

    def test_restore_puts_qidis_path_back(self) -> None:
        destination = self.root / "restored"
        self.assertEqual(popup.write_original(self.write("patched", self.patched), destination), self.sha(self.stock))
        self.assertEqual(destination.read_bytes(), self.stock)


if __name__ == "__main__":
    unittest.main()
