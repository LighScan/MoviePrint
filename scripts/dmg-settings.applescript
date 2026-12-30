-- Let Finder save the background bookmark, icon layout and window settings together.
on run argv
    set volumePath to item 1 of argv
    set installerDisk to POSIX file volumePath as alias
    set artwork to POSIX file (volumePath & "/.background/Install.tiff") as alias
    tell application "Finder"
        open installerDisk
        delay 1
        set installerWindow to container window of installerDisk
        set current view of installerWindow to icon view
        set toolbar visible of installerWindow to false
        set statusbar visible of installerWindow to false
        set bounds of installerWindow to {160, 140, 800, 480}
        set options to icon view options of installerWindow
        set arrangement of options to not arranged
        set icon size of options to 112
        set text size of options to 14
        set background picture of options to artwork
        set position of item "MoviePrint.app" of installerDisk to {153, 175}
        set position of item "Applications" of installerDisk to {487, 175}
        delay 2
        close installerWindow
        delay 3
        open installerDisk
        delay 2
        set savedOptions to icon view options of container window of installerDisk
        if (get arrangement of savedOptions) is not (not arranged) then error "Finder sorted the installer icons."
        if icon size of savedOptions is not 112 then error "Finder ignored the icon settings."
        close container window of installerDisk
    end tell
end run
