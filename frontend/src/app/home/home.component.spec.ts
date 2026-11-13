import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create HomeComponent and load /api/v1/ping successfully', async () => {
    expect(component).toBeTruthy();

    fixture.detectChanges(); // triggers ngOnInit -> checkHealth()

    const req = httpMock.expectOne('/api/v1/ping');
    expect(req.request.method).toBe('GET');

    // Simulate backend response with X-Correlation-Id header
    req.flush(
      { status: 'ok', service: 'corebank' },
      { headers: { 'X-Correlation-Id': 'test-uuid-correlation-123' } }
    );

    fixture.detectChanges();

    expect(component.pingData()).toEqual({ status: 'ok', service: 'corebank' });
    expect(component.correlationId()).toBe('test-uuid-correlation-123');
    expect(component.loading()).toBe(false);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('[data-testid="service-name"]')?.textContent?.trim()).toBe('corebank');
    expect(compiled.querySelector('[data-testid="status-badge"]')?.textContent?.trim()).toContain('ok');
    expect(compiled.querySelector('[data-testid="correlation-id"]')?.textContent?.trim()).toBe('test-uuid-correlation-123');
  });
});

