"""Write the Finder layout while the background is on its final volume."""
import sys
from pathlib import Path

from ds_store import DSStore
from mac_alias import Alias

volume = Path(sys.argv[1])
background = Alias.for_file(str(volume / ".background.tiff"))
with DSStore.open(str(volume / ".DS_Store"), "w+") as store:
    store["."]["vSrn"] = ("long", 1)
    store["."]["icvl"] = ("type", "icnv")
    store["."]["bwsp"] = {
        "WindowBounds": "{{160, 140}, {640, 340}}",
        "ShowStatusBar": False,
        "ShowToolbar": False,
        "ShowTabView": False,
        "ShowPathbar": False,
        "ShowSidebar": False,
        "ContainerShowSidebar": False,
    }
    store["."]["icvp"] = {
        "viewOptionsVersion": 1,
        "backgroundType": 2,
        "backgroundImageAlias": background.to_bytes(),
        "arrangeBy": "none",
        "labelOnBottom": True,
        "iconSize": 112.0,
        "textSize": 14.0,
        "scrollPositionX": 0.0,
        "scrollPositionY": 0.0,
    }
    store["MoviePrint.app"]["Iloc"] = (153, 175)
    store["Applications"]["Iloc"] = (487, 175)
