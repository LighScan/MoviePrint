-- Run with MoviePrint open in a fresh session. This closes its main window.
tell application "System Events"
    set host to first application process whose bundle identifier is "org.movieprint.movieprint"
    set originalPID to unix id of host
    repeat twice
        tell host
            if (count of windows) is not 1 then error "Expected one MoviePrint window"
            click (first button of window 1 whose subrole is "AXCloseButton")
            delay 0.5
            if (count of windows) is not 0 then error "Window did not close"
        end tell
        do shell script "open -b org.movieprint.movieprint"
        delay 1
        do shell script "open -b org.movieprint.movieprint"
        delay 0.5
        if (unix id of host) is not originalPID then error "MoviePrint restarted"
        if (count of windows of host) is not 1 then error "Expected exactly one reopened window"
        if not (frontmost of host) then error "MoviePrint did not come forward"
    end repeat
end tell
