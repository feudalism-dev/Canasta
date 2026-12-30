// Parlor - make games free for everyone (Experience database).
// Run ONCE in a prim on your own land each time you change FREE_FAMILIES,
// then pick it up. Never ship it with a table.
// Compile: Mono + the SAME Experience as Parlor_Http / Parlor_Register.
//
// 1. Sets the shared list (cn.free) that current hub tables read on every sit.
// 2. Adds the games to each registered owner's own list (cn.ent.<owner>), for
//    older tables that do not know about the shared list. This part is permanent:
//    taking a game out of FREE_FAMILIES later does not remove it from those lists.
// Retries by itself only if something failed. Owner touch = run again.
// See Docs/PLAN_PARLOR_HUB.md

/** Comma-separated family ids to give everyone, e.g. "rowshambo,greedy". */
string FREE_FAMILIES = "rowshambo";
/** Wait before trying again after a problem. */
float RETRY_SEC = 900.0;

string XP_FREE = "cn.free";
string XP_PREFIX = "cn.ent.";
integer PAGE = 20;
integer MAX_RETRIES = 4;
/** Wait after a throttle, and the longest we wait for any one reply. */
float PAUSE_SEC = 30.0;
float REPLY_SEC = 60.0;

integer STEP_IDLE = 0;
integer STEP_KEYS = 1;
integer STEP_READ = 2;
integer STEP_WRITE = 3;
integer STEP_FLAG = 4;

integer gStep = 0;
key gReq = NULL_KEY;
integer gFirst = 0;
list gTodo = [];
string gOld = "";
integer gRetries = 0;

integer gOwners = 0;
integer gAdded = 0;
integer gFailed = 0;

// Experience replies are "1,<value>" or "0,<error>". The value can contain commas.
integer gOk = FALSE;
string gRest = "";

takeReply(string data)
{
    integer comma = llSubStringIndex(data, ",");
    gRest = "";
    if (comma < 0)
    {
        gOk = (integer)data;
        return;
    }
    gOk = (integer)llGetSubString(data, 0, comma - 1);
    if (comma + 1 < llStringLength(data)) gRest = llGetSubString(data, comma + 1, -1);
}

string packedBody(string packed)
{
    if (llGetSubString(packed, 0, 1) == "v1")
    {
        if (llStringLength(packed) > 3) return llGetSubString(packed, 3, -1);
        return "";
    }
    return packed;
}

/** The owner's list with any missing free games added on the end. */
string withFree(string packed)
{
    string body = packedBody(packed);
    list have = llParseString2List(body, [","], []);
    list free = llParseString2List(FREE_FAMILIES, [",", " "], []);
    integer i;
    integer n = llGetListLength(free);
    for (i = 0; i < n; i++)
    {
        string fam = llList2String(free, i);
        if (llListFindList(have, [fam]) < 0)
        {
            have += [fam];
            if (body != "") body += ",";
            body += fam;
        }
    }
    return "v1|" + body;
}

/** Set the shared list. Unchecked: creates it, or replaces what was there. */
askFlag()
{
    gStep = STEP_FLAG;
    llSetTimerEvent(REPLY_SEC);
    list free = llParseString2List(FREE_FAMILIES, [",", " "], []);
    gReq = llUpdateKeyValue(XP_FREE, "v1|" + llDumpList2String(free, ","), FALSE, "");
}

askKeys()
{
    gStep = STEP_KEYS;
    llSetTimerEvent(REPLY_SEC);
    gReq = llKeysKeyValue(gFirst, PAGE);
}

askRead()
{
    gStep = STEP_READ;
    llSetTimerEvent(REPLY_SEC);
    gReq = llReadKeyValue(llList2String(gTodo, 0));
}

finishSweep(string problem)
{
    gStep = STEP_IDLE;
    gReq = NULL_KEY;
    gTodo = [];
    llSetTimerEvent(0.0);
    if (problem != "" || gFailed > 0) llSetTimerEvent(RETRY_SEC);
    if (problem != "")
    {
        llOwnerSay("Parlor free games: stopped early (" + problem + "). Will try again.");
        return;
    }
    string s = "Parlor free games: " + FREE_FAMILIES + " set as free. Checked "
        + (string)gOwners + " owners, updated " + (string)gAdded + ".";
    if (gFailed > 0) s += " " + (string)gFailed + " could not be updated; will try again.";
    else s += " Done - you can pick this up.";
    llOwnerSay(s);
}

/** Move to the next owner, or the next page when this one is done. */
nextOwner()
{
    gRetries = 0;
    if (llGetListLength(gTodo) > 0) gTodo = llDeleteSubList(gTodo, 0, 0);
    if (llGetListLength(gTodo) > 0) askRead();
    else askKeys();
}

startSweep()
{
    if (llGetListLength(llGetExperienceDetails(NULL_KEY)) == 0)
    {
        llSetTimerEvent(0.0);
        llOwnerSay("Parlor free games: compile this with your parlor Experience, then reset.");
        return;
    }
    gFirst = 0;
    gTodo = [];
    gRetries = 0;
    gOwners = 0;
    gAdded = 0;
    gFailed = 0;
    askFlag();
}

handleKeys()
{
    if (!gOk)
    {
        // Past the last key: the sweep is complete.
        if ((integer)gRest == XP_ERROR_KEY_NOT_FOUND) finishSweep("");
        else finishSweep(llGetExperienceErrorMessage((integer)gRest));
        return;
    }
    list keys = llParseString2List(gRest, [","], []);
    integer n = llGetListLength(keys);
    if (n == 0)
    {
        finishSweep("");
        return;
    }
    // A page can come back short, so step by what actually arrived.
    gFirst += n;
    gTodo = [];
    integer i;
    for (i = 0; i < n; i++)
    {
        string k = llList2String(keys, i);
        if (llSubStringIndex(k, XP_PREFIX) == 0) gTodo += [k];
    }
    gRetries = 0;
    gOwners += llGetListLength(gTodo);
    if (llGetListLength(gTodo) > 0) askRead();
    else askKeys();
}

handleRead()
{
    if (!gOk)
    {
        gFailed++;
        nextOwner();
        return;
    }
    gOld = gRest;
    string merged = withFree(gOld);
    if (packedBody(merged) == packedBody(gOld))
    {
        nextOwner();
        return;
    }
    gStep = STEP_WRITE;
    llSetTimerEvent(REPLY_SEC);
    // Checked write: never overwrites a purchase registered at the same moment.
    gReq = llUpdateKeyValue(llList2String(gTodo, 0), merged, TRUE, gOld);
}

handleWrite()
{
    if (gOk)
    {
        gAdded++;
        nextOwner();
        return;
    }
    gRetries++;
    if ((integer)gRest == XP_ERROR_RETRY_UPDATE && gRetries <= MAX_RETRIES)
    {
        askRead();
        return;
    }
    gFailed++;
    nextOwner();
}

default
{
    state_entry()
    {
        startSweep();
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    changed(integer change)
    {
        if (change & (CHANGED_OWNER | CHANGED_REGION_START)) llResetScript();
    }

    touch_start(integer n)
    {
        if (llDetectedKey(0) != llGetOwner()) return;
        if (gStep != STEP_IDLE)
        {
            llOwnerSay("Parlor free games: already checking…");
            return;
        }
        startSweep();
    }

    dataserver(key query, string data)
    {
        if (query != gReq) return;
        gReq = NULL_KEY;
        takeReply(data);
        if (!gOk && (integer)gRest == XP_ERROR_THROTTLED)
        {
            // Leave gStep as it is; the timer repeats this step.
            llSetTimerEvent(PAUSE_SEC);
            return;
        }
        if (gStep == STEP_FLAG)
        {
            if (gOk) askKeys();
            else finishSweep(llGetExperienceErrorMessage((integer)gRest));
        }
        else if (gStep == STEP_KEYS) handleKeys();
        else if (gStep == STEP_READ) handleRead();
        else if (gStep == STEP_WRITE) handleWrite();
    }

    timer()
    {
        // Idle: retry after a problem. Otherwise a reply was throttled or lost.
        if (gStep == STEP_IDLE) startSweep();
        else if (gStep == STEP_FLAG) askFlag();
        else if (gStep == STEP_KEYS) askKeys();
        else
        {
            gRetries++;
            if (gRetries > MAX_RETRIES)
            {
                gFailed++;
                nextOwner();
            }
            else askRead();
        }
    }
}
