package com.marketsimulator.controller;

import com.marketsimulator.dto.NewspaperEditionDto;
import com.marketsimulator.dto.NewspaperEditionSummaryDto;
import com.marketsimulator.service.DailyNewspaperService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/journal")
@RequiredArgsConstructor
@Tag(name = "Daily Financial Newspaper", description = "Édition quotidienne de La Gazette des Marchés (Actions, Devises, Obligations, Politique & Télégraphe X)")
@SecurityRequirement(name = "bearerAuth")
public class DailyNewspaperController {

    private final DailyNewspaperService dailyNewspaperService;

    @Operation(summary = "Obtenir l'édition quotidienne du journal (ou par date archivée, en français, anglais ou arabe)")
    @GetMapping
    public ResponseEntity<NewspaperEditionDto> getEdition(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(defaultValue = "false") boolean refresh,
            @RequestParam(defaultValue = "fr") String lang
    ) {
        return ResponseEntity.ok(dailyNewspaperService.getEdition(date, refresh, lang));
    }

    @Operation(summary = "Lister les éditions archivées récentes du journal")
    @GetMapping("/archives")
    public ResponseEntity<List<NewspaperEditionSummaryDto>> listArchives() {
        return ResponseEntity.ok(dailyNewspaperService.listArchives());
    }
}
