// ==UserScript==
// @name         VocaDB MusicBrainz Importer
// @namespace    https://github.com/ToxicGLaDOS/vocadb-musicbrainz-userscript
// @version      0.1
// @description  Allows you easily import albums from VocaDB into MusicBrainz
// @match        https://vocadb.net/Al/*
// @grant        none
// ==/UserScript==

// Docs on musicbrainz seeding: https://musicbrainz.org/doc/Development/Seeding/Release_Editor

const TARGET_SELECTOR = ".tracklist-track";
const CHECK_INTERVAL = 2000; // Check every 2000ms
let elapsedTime = 0;
const KARENT_MBID = "dae5c6a3-7d3b-4735-9851-4a7c1bb74f98";
let lastRequestTime = new Date();


let mbSearchCache = {
    "artist": {
        // We prepopulate the common cases to reduce api calls
        "gumi": "ef46bbef-dba2-46e3-b534-1b44cbddf249", // GUMI
        "初音ミク": "130d679a-9a92-4373-8348-0800b6b93a30", // Miku
        "巡音ルカ": "846fc434-3c94-4992-98c6-14dd1cee1a2a", // Luka
        "鏡音リン": "e1aa2807-9cdf-412b-a390-2103cfc725ef", // Rin
        "鏡音レン": "45999eb0-e665-4ab0-a809-0d6cd54ffe25", // Len
        "kaito": "66db94c7-229e-4d44-bb20-a8ba454edc71", // KATIO
        "鏡音レン append (power)": "45999eb0-e665-4ab0-a809-0d6cd54ffe25", // Len Append Power (same as normal Len in MB)
        "鏡音リン append (power)": "e1aa2807-9cdf-412b-a390-2103cfc725ef", // Rin Append Power (same as normal Rin in MB)
        "vy1": "f03f4638-baa2-4f7e-9aea-737d4fd8ee34", // VY1
        "氷山キヨテル": "8e8104a3-a787-43a0-a0bf-6b7e71318a31", // Hiyama Kiyoteru
        // Schema:
        // name : <mbid>
        // We can safely key off of names here because only unique names
        // are added to the cache. Anytime we find a result that includes a name
        // twice we refuse to find its id and don't add it to the cache.
    }
}

class Album {
    // type is whether its an Album/E.P./Single
    constructor(title, artists, circle, releaseDate, type, labels, catalogNumber, tracks, links) {
        this.title = title;
        this.artists = artists;
        this.circle = circle;
        this.releaseDate = releaseDate;
        this.type = type;
        this.labels = labels;
        this.tracks = tracks;
        this.catalogNumber = catalogNumber;
        this.links = links;
    }

    toString() {
        var s = `${this.title}, Release date: ${this.releaseDate}, Type: ${this.type}, Labels: ${this.labels}\n`;
        for (const track of this.tracks) {
            s += track.toString();
            s += "\n";
        }
        return s;
    }

    createForm() {
        const form = document.createElement("form");
        form.action = "https://musicbrainz.org/release/add"
        form.method = "post"
        form.target = "_blank"
        form.id = "importer"
        form.style.display = "none"

        var name = document.createElement("input");
        name.name = "name";
        name.value = this.title;
        form.appendChild(name);

        if (this.circle) {
            var artist = document.createElement("input");
            artist.name = `artist_credit.names.0.artist.name`;
            artist.value = this.circle;
            form.appendChild(artist);
        } else {
            for (var i = 0; i < this.artists.length; i++) {
                var artistName = this.artists[i].name;
                var artist = document.createElement("input");
                artist.name = `artist_credit.names.${i}.artist.name`;
                artist.value = artistName;
                form.appendChild(artist);
            }
        }


        var releaseYear = document.createElement("input");
        releaseYear.name = "events.0.date.year";
        releaseYear.value = (new Date(this.releaseDate)).getFullYear()
        form.appendChild(releaseYear);

        console.log(this.releaseDate);
        var releaseMonth = document.createElement("input");
        releaseMonth.name = "events.0.date.month";
        releaseMonth.value = (new Date(this.releaseDate)).getMonth() + 1 // +1 because .getMonth() is 0 indexed (Jan = 0)
        form.appendChild(releaseMonth);

        var releaseDay = document.createElement("input");
        releaseDay.name = "events.0.date.day";
        releaseDay.value = (new Date(this.releaseDate)).getDate()
        form.appendChild(releaseDay);

        var type = document.createElement("input");
        type.name = "type";
        type.value = this.type;
        form.appendChild(type);

        if (this.labels != null) {
            var label = document.createElement("input");
            label.value = this.labels.name;
            label.name = 'labels.0.name';
            form.appendChild(label);

            var labelMBID = document.createElement("input");
            labelMBID.name = 'labels.0.mbid';
            labelMBID.value = this.labels.mbid;
            form.appendChild(labelMBID);

            var catalogNumber = document.createElement("input");
            catalogNumber.name = 'labels.0.catalog_number';
            catalogNumber.value = this.labels.catalogNumber;
            form.appendChild(catalogNumber);
        }


        for (const track of this.tracks) {
            var trackTitle = document.createElement("input");
            trackTitle.name = `mediums.0.track.${track.trackNumber - 1}.name`;
            trackTitle.value = track.title;
            form.appendChild(trackTitle);

            var trackDuration = document.createElement("input");
            trackDuration.name = `mediums.0.track.${track.trackNumber - 1}.length`;
            trackDuration.value = track.duration;
            form.appendChild(trackDuration);

            for (var i = 0; i < track.artists.length; i++) {
                var trackArtist = document.createElement("input");
                trackArtist.name = `mediums.0.track.${track.trackNumber - 1}.artist_credit.names.${i}.name`
                trackArtist.value = track.artists[i].name;
                var trackArtistID = document.createElement("input");
                trackArtistID.name = `mediums.0.track.${track.trackNumber - 1}.artist_credit.names.${i}.mbid`
                trackArtistID.value = track.artists[i].mbid;
                var trackArtistJoinPhrase = document.createElement("input");
                trackArtistJoinPhrase.name = `mediums.0.track.${track.trackNumber - 1}.artist_credit.names.${i}.join_phrase`
                trackArtistJoinPhrase.value = track.artists[i].joinPhrase;

                form.appendChild(trackArtist);
                form.appendChild(trackArtistID);
                form.appendChild(trackArtistJoinPhrase);
            }
        }

        // We need to increment for each link _type_, not each link
        //
        // For example, for bandcamp links we add
        // urls.0.url = <band>.bandcamp.com/<album>
        // urls.0.link_type = 85 (stream for free)
        // and also
        // urls.1.url = <band>.bandcamp.com/<album>
        // urls.1.link_type = 74 (purchase for download)
        //
        // The duplicate links get merged by MusicBrainz automatically
        var index = 0;
        for (const link of this.links) {
            for (const linkType of link.linkTypes) {
                var linkInput = document.createElement("input");
                linkInput.name = `urls.${index}.url`;
                linkInput.value = link.href;
                form.appendChild(linkInput);

                var linkTypeInput = document.createElement("input");
                linkTypeInput.name = `urls.${index}.link_type`;
                linkTypeInput.value = linkType;
                form.appendChild(linkTypeInput);

                index++;
            }

        }

        return form;
    }
}

class Track {
    constructor(trackNumber, title, artists, duration) {
        this.trackNumber = trackNumber;
        this.title = title;
        this.artists = artists;
        this.duration = duration;
    }

    toString() {
        return `${this.trackNumber}. Title: ${this.title}, Artists: ${this.artists}, Duration: ${this.duration}`;
    }
}

class Label {
    constructor(name, mbid, catalogNumber) {
        this.name = name;
        this.mbid = mbid; // MusicBrainz ID
        this.catalogNumber = catalogNumber;
    }
}

class Link {
    constructor(href, linkTypes) {
        this.href = href;
        this.linkTypes = linkTypes; // This is an integer ID
    }

    static typeToID(type) {
        switch (type) {
            case "stream for free":
                return 85;
            case "purchase for download":
                return 74;
            default:
                throw `Unexpected type of link "${type}"`
        }
    }
}

class Artist {
    constructor(name, mbid, joinPhrase) {
        this.name = name;
        this.mbid = mbid;
        this.joinPhrase = joinPhrase;
    }
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForMBRateLimit() {
    let now = new Date();
    let difference = now - lastRequestTime;
    // Milliseconds remaining until we've waited 1 second
    // negative values are okay!
    let millisRemaining = 1000 - difference;
    await sleep(millisRemaining);

    // We assume a request happens immediately after this
    // so we reset the lastRequestTime
    lastRequestTime = new Date();
}

async function tryArtistMBIDLookup(artistName) {
    var artistMBID = null;
    let lowerAristName = artistName.toLowerCase();
    // Check cache first
    if (mbSearchCache.artist[lowerAristName] != undefined) {
        console.log(`Using cache for: ${lowerAristName}`)
        artistMBID = mbSearchCache.artist[lowerAristName]
    } else {
        let url = `https://musicbrainz.org/ws/2/artist?query=artist:${lowerAristName}&fmt=json`;

        let retryCount = 10;
        let response = null;
        // Retry up to 10 times.
        // Musicbrainz has some pretty strict global rate limits so this
        // request fails with a 503 pretty often
        for (var i = 0; i < retryCount; i++) {
            await waitForMBRateLimit();
            console.log(`awaiting ${url}`);
            response = await fetch(url);
            if (response.status == 503) {
                if (i == retryCount - 1) {
                    console.log(`Failed to fetch artist musicbrainz id ${retryCount} times. Giving up. :(`);
                    return null;
                } else {
                    console.log("Failed to fetch artist musicbrainz id, retrying");
                }
            } else {
                // Break to escape the retry loop
                break;
            }
        }

        const result = await response.json();
        for (var artist of result.artists) {
            if (artist.name.toLowerCase() == lowerAristName) {
                if (artistMBID != null) {
                    console.log("Multiple artists share this name. Refusing to guess at an MBID");
                    // TODO: Cache dupes somehow so we don't have to look them up again
                    return null;
                }
                artistMBID = artist.id;
            }
        }
    }

    if (artistMBID) {
        // Add this entry to the cache
        console.log(`Caching ${lowerAristName}`);
        mbSearchCache.artist[lowerAristName] = artistMBID
        return artistMBID;
    } else {
        return null;
    }
}

// Gets the text content that is contained directly within an element
// Example: Given <div>Foo bar baz<small>Small text</small></div>
// .textContent would return "Foo bar bazSmall text"
// This function returns "Foo bar baz"
function getDirectTextContent(element) {
    return Array.prototype.filter
            .call(element.childNodes, (child) => child.nodeType === Node.TEXT_NODE)
            .map((child) => child.textContent)
            .join('')
            .trim();
}

async function getTracks() {
    var trackObjs = [];
    var tracks = document.getElementsByClassName("tracklist-track");

    for (var track of tracks) {
        const trackNumber = parseInt(track.getElementsByClassName("tracklist-trackNumber")[0].textContent);
        var trackTitleElement = track.getElementsByClassName("tracklist-trackTitle")[0];
        // This is some jank to pull out *only* the direct textContent, without any children's
        // textContent. Which happens to only be the track duration in this case
        var trackDuration = getDirectTextContent(trackTitleElement);

        // Remove parens
        trackDuration = trackDuration.match(/\((.*)\)/)[1]

        const artists_text = trackTitleElement.getElementsByTagName("small")[0].textContent;
        var trackTitle = trackTitleElement.getElementsByTagName("span")[0].getElementsByTagName("a")[0].innerHTML;
        let featSplits = artists_text.split(" feat. ");
        if (featSplits.length > 2) {
            throw new Error("Didn't expect multiple feat.'s in track artist");
        }
        var producers = featSplits[0].split(", ");
        var vocalists = []
        if (featSplits.length == 2) {
            vocalists = featSplits[1].split(", ");
        }
        var artists = [];
        for (var i = 0; i < producers.length; i++) {
            let artistName = producers[i];
            let artistMBID = await tryArtistMBIDLookup(artistName);
            var joinPhrase = null;
            if (i == producers.length - 1) {
                if (vocalists.length > 0) {
                    joinPhrase = " feat. ";
                } else {
                    joinPhrase = "";
                }
            } else {
                joinPhrase = ", ";
            }
            artists.push(new Artist(artistName, artistMBID, joinPhrase));
        }
        for (var i = 0; i < vocalists.length; i++) {
            let artistName = vocalists[i];
            let artistMBID = await tryArtistMBIDLookup(artistName);
            if (i == vocalists.length - 1) {
                joinPhrase = "";
            } else {
                joinPhrase = ", ";
            }
            artists.push(new Artist(artistName, artistMBID, joinPhrase));
        }
        trackObjs.push(new Track(trackNumber, trackTitle, artists, trackDuration));
    }

    return trackObjs;
}

async function getAlbum() {
    var tracks = await getTracks();
    var propertiesTable = document.getElementsByClassName("properties")[0].getElementsByTagName("tbody")[0];
    var title = null;
    var artists = null;
    var circle = null;
    var type = null;
    var labels = null;
    var releaseDate = null;
    var catalogNumber = null;
    var officialLinks = [];

    for (var tableRow of propertiesTable.childNodes) {
        const rowLabel = tableRow.childNodes[0].textContent;
        const rowData = tableRow.childNodes[1];

        if (rowLabel == "Name") {
            title = rowData.textContent;
        } else if (rowLabel == "Producers") {
            // If only a single producer then
            // we call that the artist
            // TODO: Should we check for circles in this case?
            if (rowData.childNodes.length == 1) {
                artists = rowData.textContent
            }
        } else if (rowLabel == "Circle") {
            circle = rowData.textContent;
        } else if (rowLabel == "Type") {
            if (rowData.textContent == "E.P.") {
                type = "EP"
            }
            else if (rowData.textContent == "Original album") {
                type = "Album"
            } else {
                type = rowData.textContent;
            }
        } else if (rowLabel == "Label(s)") {
            // karent is an especially common case that we can do
            // without trying to look up the labels with the api
            if (rowData.textContent.toLowerCase() == "karent") {
                labels = new Label("KARENT", KARENT_MBID, null);
            }
            else {
                labels = new Label(null, rowData.textContent, null);
            }
        } else if (rowLabel == "Release date") {
            releaseDate = getDirectTextContent(rowData);
        } else if (rowLabel == "Catalog number") {
            labels.catalogNumber = rowData.textContent;
        } else if (rowLabel == "Official links") {
            for (const link of rowData.getElementsByTagName("a")) {
                if (link.href.match(/.*spotify.com.*/)) {
                    officialLinks.push(new Link(link.href, [Link.typeToID("stream for free")]));
                }
                else if (link.href.match(/.*bandcamp.com.*/)) {
                    // TODO (enhancement): Check if they sell physical media and report "purchase for mail-order"
                    officialLinks.push(new Link(link.href, [Link.typeToID("stream for free"), Link.typeToID("purchase for download")]));
                }
            }
        }
    }
    const album = new Album(title, artists, circle, releaseDate, type, labels, catalogNumber, tracks, officialLinks)
    return album;
}

function addImportButton () {
    var mainPanel = document.querySelector('[role="tabpanel"]');

    var importButton = document.createElement("button");
    importButton.textContent = "Import to MusicBrainz"

    importButton.onclick = async () => {
        var album = await getAlbum();
        var form = album.createForm();

        document.body.insertAdjacentElement("beforebegin", form)
        form.submit();

        console.log(album.toString());
    };

    mainPanel.appendChild(importButton);
}

function main () {
    'use strict';

    addImportButton();
}

// Poll to see if TARGET_SELECTOR is loaded yet
const intervalId = setInterval(() => {
    console.log("Trying");
    elapsedTime += CHECK_INTERVAL;
    const targetElement = document.querySelector(TARGET_SELECTOR);

    if (targetElement) {
        console.log("Element found! Executing code...");
        clearInterval(intervalId); // Stop polling
        main();
    }
}, CHECK_INTERVAL);
